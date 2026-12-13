/**
 * WhatsApp database extraction, LID aware.
 *
 * WhatsApp now addresses direct messages by LID (a long number at @lid),
 * not by the phone number JID. Resolving phone -> PN jid row -> chat
 * therefore finds nothing. The missing step is the jid_map table:
 *
 *   phone/name -> wa.db wa_contacts -> PN jid row (s.whatsapp.net)
 *   -> jid_map.jid_row_id = PN row, giving jid_map.lid_row_id
 *   -> chat.jid_row_id in (LID row, PN row) -> message.chat_row_id
 *
 * The extractor below is a self contained Python script (standard library
 * only). It copies msgstore.db and wa.db, queries the copies read only,
 * deletes the copies, and writes normalized JSON. It never writes to the
 * live databases and never touches the WhatsApp key file. Message data
 * stays on the device; only the normalized JSON the user asked for is read
 * back by the importer.
 */

export interface WhatsAppDbOptions {
  msgstorePath: string;
  waDbPath: string;
  query: string;
  chatRowId: number;
  jid: string;
  limit: number;
  offset: number;
  fromMs: number;
  toMs: number;
  mergeMatches: boolean;
  pick: "" | "largest" | "latest" | "first";
  timestampOffsetMinutes: number;
  keepSnapshot: boolean;
}

export interface WhatsAppChatCandidate {
  chatRowId: number;
  subject: string;
  jid: string;
  resolvedName: string;
  messageCount: number;
  lastTimestamp: number;
  hidden: boolean;
  archived: boolean;
}

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export const WHATSAPP_EXTRACTOR_PYTHON = String.raw`#!/usr/bin/env python3
"""LID-aware WhatsApp msgstore extractor for Operit 3. Read only.

Usage: python3 wa_import_extract.py <config.json>
Config keys: mode (extract|list), msgstore_path, wa_db_path, query,
chat_row_id, jid, limit, offset, from_ms, to_ms, merge_matches, pick,
timestamp_offset_minutes, keep_snapshot, temp_dir, output_path.
Writes normalized JSON to output_path and prints a one line summary.
Copies the databases before querying and deletes the copies after.
Never writes to the live databases. Never reads the WhatsApp key file.
"""
import json, os, shutil, sqlite3, sys, tempfile

TYPES = {0: "text", 1: "image", 2: "audio", 3: "video", 4: "contact",
         5: "location", 7: "system", 9: "document", 10: "call",
         13: "gif", 15: "sticker", 20: "sticker", 25: "product",
         28: "revoked", 42: "view once", 64: "call", 66: "poll",
         90: "system", 99: "system"}
SYSTEM_TYPES = {7, 90, 99}


def columns(con, table):
    try:
        return [row[1] for row in con.execute("PRAGMA table_info(%s)" % table)]
    except Exception:
        return []


def has_table(con, table):
    row = con.execute(
        "select count(*) from sqlite_master where type='table' and name=?",
        (table,)).fetchone()
    return bool(row and row[0])


class Resolver:
    def __init__(self, con, wa):
        self.con = con
        self.wa = wa
        self.has_jid_map = has_table(con, "jid_map")
        self.contact_cache = {}

    def jid_rows(self, user, server=None):
        if server:
            return [r[0] for r in self.con.execute(
                "select _id from jid where user=? and server=?", (user, server))]
        return [r[0] for r in self.con.execute(
            "select _id from jid where user=?", (user,))]

    def jid_of_row(self, row_id):
        if row_id is None:
            return ("", "")
        row = self.con.execute(
            "select user, server from jid where _id=?", (row_id,)).fetchone()
        return (row[0] or "", row[1] or "") if row else ("", "")

    def lid_rows_for_pn(self, pn_row):
        if not self.has_jid_map:
            return []
        return [r[0] for r in self.con.execute(
            "select lid_row_id from jid_map where jid_row_id=?", (pn_row,))]

    def pn_rows_for_lid(self, lid_row):
        if not self.has_jid_map:
            return []
        return [r[0] for r in self.con.execute(
            "select jid_row_id from jid_map where lid_row_id=?", (lid_row,))]

    def contact_name(self, pn_user):
        if not pn_user:
            return ""
        if pn_user in self.contact_cache:
            return self.contact_cache[pn_user]
        name = ""
        if self.wa is not None:
            try:
                row = self.wa.execute(
                    "select display_name, wa_name from wa_contacts "
                    "where jid=? or number=? or jid like ? limit 1",
                    (pn_user + "@s.whatsapp.net", pn_user,
                     pn_user + "@%")).fetchone()
                if row:
                    name = row[0] or row[1] or ""
            except Exception:
                name = ""
        self.contact_cache[pn_user] = name
        return name

    def name_for_jid_row(self, row_id):
        user, server = self.jid_of_row(row_id)
        if server == "lid":
            for pn_row in self.pn_rows_for_lid(row_id):
                pn_user, _ = self.jid_of_row(pn_row)
                name = self.contact_name(pn_user)
                if name:
                    return name
            return ""
        if server in ("s.whatsapp.net", "c.us"):
            return self.contact_name(user)
        return ""

    def chat_rows_for_jid_rows(self, row_ids):
        chats = {}
        ids = [r for r in dict.fromkeys(row_ids) if r is not None]
        if not ids:
            return chats
        marks = ",".join("?" * len(ids))
        sql = ("select c._id, c.subject, c.hidden, c.archived, c.jid_row_id "
               "from chat c where c.jid_row_id in (%s)" % marks)
        for row in self.con.execute(sql, ids):
            chats[row[0]] = row
        return chats

    def describe_chat(self, row):
        chat_id, subject, hidden, archived, jid_row = row
        user, server = self.jid_of_row(jid_row)
        count, last = self.con.execute(
            "select count(*), max(timestamp) from message where chat_row_id=?",
            (chat_id,)).fetchone()
        resolved = self.name_for_jid_row(jid_row)
        return {
            "chatRowId": chat_id,
            "subject": subject or "",
            "jid": (user + "@" + server) if user else "",
            "resolvedName": resolved or subject or user,
            "messageCount": count or 0,
            "lastTimestamp": last or 0,
            "hidden": bool(hidden),
            "archived": bool(archived),
        }


def snapshot(msgstore, wa_db, temp_dir):
    work = tempfile.mkdtemp(prefix="wa_import_", dir=temp_dir or None)
    dst = os.path.join(work, "msgstore.db")
    for suffix in ("", "-wal", "-shm"):
        try:
            shutil.copy(msgstore + suffix, dst + suffix)
        except Exception:
            if suffix == "":
                raise
    wa_dst = ""
    if wa_db and os.path.exists(wa_db):
        wa_dst = os.path.join(work, "wa.db")
        try:
            shutil.copy(wa_db, wa_dst)
        except Exception:
            wa_dst = ""
    return work, dst, wa_dst


def find_candidates(resolver, cfg):
    con = resolver.con
    chats = {}
    chat_row_id = int(cfg.get("chat_row_id") or 0)
    if chat_row_id:
        for row in con.execute(
                "select _id, subject, hidden, archived, jid_row_id "
                "from chat where _id=?", (chat_row_id,)):
            chats[row[0]] = row
        return chats
    jid = (cfg.get("jid") or "").strip()
    if jid:
        if "@" in jid:
            user, server = jid.split("@", 1)
            rows = resolver.jid_rows(user, server)
        else:
            rows = resolver.jid_rows(jid)
        expanded = list(rows)
        for row in rows:
            expanded += resolver.lid_rows_for_pn(row)
            expanded += resolver.pn_rows_for_lid(row)
        return resolver.chat_rows_for_jid_rows(expanded)
    query = (cfg.get("query") or "").strip()
    if not query:
        return chats
    digits = "".join(ch for ch in query if ch.isdigit())
    contacts = []
    if resolver.wa is not None:
        try:
            if len(digits) >= 7:
                contacts = list(resolver.wa.execute(
                    "select jid, display_name, wa_name from wa_contacts "
                    "where jid like ? or number like ?",
                    ("%" + digits + "%", "%" + digits + "%")))
            if not contacts:
                like = "%" + query.lower() + "%"
                contacts = list(resolver.wa.execute(
                    "select jid, display_name, wa_name from wa_contacts "
                    "where lower(display_name) like ? or lower(wa_name) like ?",
                    (like, like)))
        except Exception:
            contacts = []
    jid_rows = []
    for contact_jid, _dn, _wn in contacts:
        user = (contact_jid or "").split("@")[0]
        if not user:
            continue
        pn_rows = resolver.jid_rows(user, "s.whatsapp.net")
        jid_rows += pn_rows
        for pn in pn_rows:
            jid_rows += resolver.lid_rows_for_pn(pn)
        lid_rows = resolver.jid_rows(user, "lid")
        jid_rows += lid_rows
        for lid in lid_rows:
            jid_rows += resolver.pn_rows_for_lid(lid)
    if len(digits) >= 7:
        # Direct phone lookup even when wa.db has no contact row.
        for candidate in {digits, digits.lstrip("0")}:
            pn_rows = resolver.jid_rows(candidate, "s.whatsapp.net")
            jid_rows += pn_rows
            for pn in pn_rows:
                jid_rows += resolver.lid_rows_for_pn(pn)
    chats.update(resolver.chat_rows_for_jid_rows(jid_rows))
    if not chats:
        like = "%" + query.lower() + "%"
        for row in con.execute(
                "select _id, subject, hidden, archived, jid_row_id "
                "from chat where lower(subject) like ?", (like,)):
            chats[row[0]] = row
    return chats


def extract_messages(resolver, chat_ids, cfg, fallback_name):
    con = resolver.con
    offset_ms = int(cfg.get("timestamp_offset_minutes") or 0) * 60000
    limit = int(cfg.get("limit") or 0)
    offset = int(cfg.get("offset") or 0)
    from_ms = int(cfg.get("from_ms") or 0)
    to_ms = int(cfg.get("to_ms") or 0)
    media_cols = columns(con, "message_media")
    has_media = bool(media_cols)
    marks = ",".join("?" * len(chat_ids))
    sql = ("select m._id, m.chat_row_id, m.timestamp, m.from_me, "
           "m.message_type, m.text_data, m.sender_jid_row_id")
    if has_media:
        sql += ", mm.mime_type, mm.media_caption, mm.media_name"
    sql += " from message m"
    if has_media:
        sql += " left join message_media mm on mm.message_row_id = m._id"
    sql += " where m.chat_row_id in (%s)" % marks
    params = list(chat_ids)
    if from_ms:
        sql += " and m.timestamp >= ?"
        params.append(from_ms - offset_ms)
    if to_ms:
        sql += " and m.timestamp <= ?"
        params.append(to_ms - offset_ms)
    sql += " order by m.timestamp asc, m._id asc"
    if limit:
        sql += " limit ? offset ?"
        params += [limit, offset]
    elif offset:
        sql += " limit -1 offset ?"
        params.append(offset)
    messages = []
    for row in con.execute(sql, params):
        (_id, _chat, ts, from_me, mtype, text, sender_row) = row[:7]
        mime = caption = media_name = ""
        if has_media and len(row) > 7:
            mime, caption, media_name = row[7] or "", row[8] or "", row[9] or ""
        kind = TYPES.get(mtype, "type %s" % mtype)
        extras = []
        body = text or ""
        if caption and caption != body:
            extras.append(caption)
        if media_name:
            extras.append("[%s: %s]" % (kind, media_name))
        elif mtype not in (0, None) and kind != "text":
            extras.append("[%s]" % kind)
        if mime and mtype not in (0, None):
            extras.append("[mime: %s]" % mime)
        sender_name = ""
        sender_jid = ""
        if sender_row:
            user, server = resolver.jid_of_row(sender_row)
            sender_jid = (user + "@" + server) if user else ""
            sender_name = resolver.name_for_jid_row(sender_row)
        if from_me:
            author = "You"
        else:
            author = sender_name or fallback_name or "Unknown"
        messages.append({
            "id": str(_id),
            "timestamp": (ts or 0) + offset_ms,
            "author": author,
            "author_id": sender_jid,
            "self": bool(from_me),
            "is_system": mtype in SYSTEM_TYPES,
            "deleted": mtype == 28,
            "text": body,
            "extras": extras,
        })
    return messages


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "config path required"}))
        return 2
    with open(sys.argv[1], "r", encoding="utf-8") as handle:
        cfg = json.load(handle)
    output_path = cfg["output_path"]
    work, dst, wa_dst = snapshot(
        cfg["msgstore_path"], cfg.get("wa_db_path") or "",
        cfg.get("temp_dir") or "")
    try:
        con = sqlite3.connect("file:%s?mode=ro" % dst, uri=True)
        wa = sqlite3.connect("file:%s?mode=ro" % wa_dst, uri=True) if wa_dst else None
        resolver = Resolver(con, wa)
        mode = cfg.get("mode") or "extract"
        if mode == "list":
            limit = int(cfg.get("limit") or 50)
            query = (cfg.get("query") or "").lower()
            rows = list(con.execute(
                "select c._id, c.subject, c.hidden, c.archived, c.jid_row_id "
                "from chat c"))
            described = [resolver.describe_chat(row) for row in rows]
            described = [d for d in described if d["messageCount"] > 0]
            if query:
                described = [d for d in described
                             if query in (d["subject"] + " " + d["resolvedName"]
                                          + " " + d["jid"]).lower()]
            described.sort(key=lambda d: d["lastTimestamp"], reverse=True)
            result = {"mode": "list", "chats": described[:limit],
                      "total": len(described)}
        else:
            chats = find_candidates(resolver, cfg)
            candidates = [resolver.describe_chat(row) for row in chats.values()]
            candidates.sort(key=lambda d: d["messageCount"], reverse=True)
            if not candidates:
                result = {"error": "no_chat_found", "candidates": [],
                          "hint": "No chat matched. Check the query, or list "
                                  "chats first. LID addressing is handled "
                                  "through jid_map when present.",
                          "hasJidMap": resolver.has_jid_map}
            elif len(candidates) > 1 and not cfg.get("merge_matches") \
                    and not cfg.get("pick"):
                result = {"error": "multiple_chats", "candidates": candidates,
                          "hint": "More than one chat matched. Pass "
                                  "chat_row_id, pick, or merge_matches."}
            else:
                if cfg.get("merge_matches"):
                    chosen = candidates
                elif cfg.get("pick") == "latest":
                    chosen = [max(candidates, key=lambda d: d["lastTimestamp"])]
                elif cfg.get("pick") == "first":
                    chosen = [candidates[-1]]
                else:
                    chosen = [candidates[0]]
                chat_ids = [d["chatRowId"] for d in chosen]
                title = chosen[0]["resolvedName"] or chosen[0]["subject"] \
                    or cfg.get("query") or "WhatsApp chat"
                if len(chosen) > 1:
                    title = cfg.get("query") or title
                messages = extract_messages(resolver, chat_ids, cfg, title)
                result = {
                    "title": title,
                    "subtitle": "WhatsApp database import, chat row(s) "
                                + ", ".join(str(i) for i in chat_ids),
                    "source_id": chosen[0]["jid"] or str(chat_ids[0]),
                    "candidates": candidates,
                    "chosen": chosen,
                    "hasJidMap": resolver.has_jid_map,
                    "messages": messages,
                }
        con.close()
        if wa is not None:
            wa.close()
    finally:
        if not cfg.get("keep_snapshot"):
            shutil.rmtree(work, ignore_errors=True)
    parent = os.path.dirname(output_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as handle:
        json.dump(result, handle)
    summary = {"output_path": output_path,
               "error": result.get("error", ""),
               "messages": len(result.get("messages", [])),
               "chats": len(result.get("chats", [])),
               "candidates": len(result.get("candidates", []))}
    print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    sys.exit(main())
`;
