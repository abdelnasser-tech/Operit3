import React from 'react';
import type {ChannelReport,Request} from '../src/api';
import {Icon} from './icons';
export function ChannelSessions({report,busy,onAction}:{report:ChannelReport|undefined;busy:boolean;onAction:(request:Request)=>void}){
  if(!report?.sessions.length)return <div className="channel-empty"><strong>No sessions found yet</strong><p>After a connected Bot receives a message, the session appears here automatically.</p></div>;
  return <div className="channel-sessions">{report.sessions.map(session=><article className="channel-session" key={session.key}>
    <div className="session-heading"><span className="session-scene">{session.scene==='group'?'Group chat':'Direct chat'}</span><strong>{session.title}</strong><span className={`status ${session.enabled?'complete':'neutral'}`}>{session.enabled?'Maintenance on':'Maintenance off'}</span></div>
    <p className="session-workspace"><Icon name="folder" size={14}/>{session.workspacePath||'No workspace bound yet'}</p>
    <p className="form-help">{!session.chatId?'Create the app chat matching this Bot session, then bind the workspace to maintain in the app.':!session.workspacePath?'Find this session in the app chat list; maintenance can start after binding a workspace.':'Reuse this Bot chat model, tool permissions and workspace. The workspace must be a Git repository root with a first commit done; background tasks go to subagents.'}</p>
    {session.error&&<p className="channel-error">{session.error}</p>}
    <div className="channel-actions">{!session.chatId?<button className="button secondary" disabled={busy} onClick={()=>onAction({action:'prepare_channel_chat',channel:session.channel,conversationKey:session.key})}>Create session chat</button>:<button className={`button ${session.enabled?'secondary':'primary'}`} disabled={busy||(!session.enabled&&!session.workspacePath)} onClick={()=>onAction({action:'bind_chat',chatId:session.chatId!,enabled:!session.enabled})}>{session.enabled?'Stop maintenance':'Start maintenance'}</button>}</div>
  </article>)}</div>;
}
