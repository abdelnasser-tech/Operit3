"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "github_tools",
    "display_name": {
        "en": "GitHub Tools"
    },
    "description": {
        "en": "Operit 1 GitHub toolkit on the Operit 2 host: search, repos, issues, pull requests, file contents and commits, branches, repo patch blocks, local apply, terminal, and a connectivity self-test, plus code search, commits, releases, and workflow runs. Token optional for public reads, required for writes. Every option has a stored default in GitHub settings, none is hidden."
    },
    "category": "Development",
    "tools": [
        {
            "name": "search_repositories",
            "description": {
                "en": "Search GitHub repositories (/search/repositories)."
            },
            "parameters": [
                {
                    "name": "query",
                    "description": {
                        "en": "Search keywords, GitHub search query syntax."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "sort",
                    "description": {
                        "en": "stars, forks, help-wanted-issues, or updated."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "order",
                    "description": {
                        "en": "desc or asc."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "search_code",
            "description": {
                "en": "Search code across GitHub (/search/code). Needs a token for most queries."
            },
            "parameters": [
                {
                    "name": "query",
                    "description": {
                        "en": "Code search query, e.g. repo:owner/name extension:ts foo."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "sort",
                    "description": {
                        "en": "indexed."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "order",
                    "description": {
                        "en": "desc or asc."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "get_repository",
            "description": {
                "en": "Get repository information (/repos/{owner}/{repo})."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "get_authenticated_user",
            "description": {
                "en": "Get the user the configured token belongs to (/user). Proves the token works."
            },
            "parameters": []
        },
        {
            "name": "rate_limit",
            "description": {
                "en": "Show GitHub API rate limit status (/rate_limit)."
            },
            "parameters": []
        },
        {
            "name": "list_issues",
            "description": {
                "en": "List repository issues. GitHub also returns pull requests here; include_pull_requests controls whether they stay."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "state",
                    "description": {
                        "en": "open, closed, or all. Default open."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "labels",
                    "description": {
                        "en": "Comma-separated label names."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "creator",
                    "description": {
                        "en": "Creator login."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "assignee",
                    "description": {
                        "en": "Assignee login, or none, or *."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "mentioned",
                    "description": {
                        "en": "Mentioned login."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "milestone",
                    "description": {
                        "en": "Milestone number, or none, or *."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "since",
                    "description": {
                        "en": "ISO 8601 timestamp, only issues updated after it."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sort",
                    "description": {
                        "en": "created, updated, or comments."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "direction",
                    "description": {
                        "en": "asc or desc."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "include_pull_requests",
                    "description": {
                        "en": "Keep pull requests in the result. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "create_issue",
            "description": {
                "en": "Create an issue. Needs a token."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "title",
                    "description": {
                        "en": "Issue title."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "body",
                    "description": {
                        "en": "Issue body."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "labels",
                    "description": {
                        "en": "Label names, array or comma-separated."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "assignees",
                    "description": {
                        "en": "Assignee logins, array or comma-separated."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "milestone",
                    "description": {
                        "en": "Milestone number."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "comment_issue",
            "description": {
                "en": "Comment on an issue or pull request. Needs a token."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "issue_number",
                    "description": {
                        "en": "Issue or PR number."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "body",
                    "description": {
                        "en": "Comment body."
                    },
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "list_issue_comments",
            "description": {
                "en": "List comments on an issue or pull request."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "issue_number",
                    "description": {
                        "en": "Issue or PR number."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "since",
                    "description": {
                        "en": "ISO 8601 timestamp."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sort",
                    "description": {
                        "en": "created or updated."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "direction",
                    "description": {
                        "en": "asc or desc."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "list_pull_requests",
            "description": {
                "en": "List pull requests."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "state",
                    "description": {
                        "en": "open, closed, or all. Default open."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "head",
                    "description": {
                        "en": "Head filter, branch or owner:branch."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "base",
                    "description": {
                        "en": "Base branch filter."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sort",
                    "description": {
                        "en": "created, updated, popularity, or long-running."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "direction",
                    "description": {
                        "en": "asc or desc."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "create_pull_request",
            "description": {
                "en": "Create a pull request. Needs a token."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "title",
                    "description": {
                        "en": "PR title."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "head",
                    "description": {
                        "en": "Head branch, e.g. feature-branch or owner:branch."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "base",
                    "description": {
                        "en": "Base branch, e.g. main."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "body",
                    "description": {
                        "en": "PR body."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "draft",
                    "description": {
                        "en": "Open as draft. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "maintainer_can_modify",
                    "description": {
                        "en": "Allow maintainers to modify the head branch."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "get_pull_request",
            "description": {
                "en": "Get pull request details."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "pull_number",
                    "description": {
                        "en": "PR number."
                    },
                    "type": "number",
                    "required": true
                }
            ]
        },
        {
            "name": "merge_pull_request",
            "description": {
                "en": "Merge a pull request. Needs a token."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "pull_number",
                    "description": {
                        "en": "PR number."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "commit_title",
                    "description": {
                        "en": "Merge commit title."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "commit_message",
                    "description": {
                        "en": "Merge commit message."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "merge_method",
                    "description": {
                        "en": "merge, squash, or rebase. Default is the configured method (merge)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sha",
                    "description": {
                        "en": "Expected head SHA, merge fails if it moved."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "get_file_content",
            "description": {
                "en": "Read a repository file or list a directory (/contents). Base64 file content is decoded to decoded_text. Empty path lists the repo root."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "path",
                    "description": {
                        "en": "File or directory path, e.g. README.md. Empty lists root."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "ref",
                    "description": {
                        "en": "Branch, tag, or SHA."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "create_or_update_file",
            "description": {
                "en": "Create or update a repository file and commit it. Needs a token. The current sha is resolved automatically when updating."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "path",
                    "description": {
                        "en": "File path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "message",
                    "description": {
                        "en": "Commit message."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "content",
                    "description": {
                        "en": "File content."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "content_encoding",
                    "description": {
                        "en": "utf-8 or base64. Default utf-8."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "branch",
                    "description": {
                        "en": "Target branch."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sha",
                    "description": {
                        "en": "Known blob sha when updating."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "committer",
                    "description": {
                        "en": "Committer object {name, email, date?}."
                    },
                    "type": "object",
                    "required": false
                },
                {
                    "name": "author",
                    "description": {
                        "en": "Author object {name, email, date?}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "patch_file_in_repo",
            "description": {
                "en": "Patch a repository file with [START-REPLACE]/[START-DELETE] blocks containing [OLD] and [NEW] sections, then commit. Needs a token unless dry_run. An OLD block matching more than one place is refused."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "path",
                    "description": {
                        "en": "File path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "message",
                    "description": {
                        "en": "Commit message."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "patch",
                    "description": {
                        "en": "Diff blocks string, multiple blocks allowed."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "branch",
                    "description": {
                        "en": "Target branch."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "dry_run",
                    "description": {
                        "en": "Return the patched text without committing. Default false."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "delete_file",
            "description": {
                "en": "Delete a repository file and commit. Needs a token. Sha resolves automatically."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "path",
                    "description": {
                        "en": "File path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "message",
                    "description": {
                        "en": "Commit message."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "branch",
                    "description": {
                        "en": "Target branch."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sha",
                    "description": {
                        "en": "Known blob sha."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "committer",
                    "description": {
                        "en": "Committer object {name, email, date?}."
                    },
                    "type": "object",
                    "required": false
                },
                {
                    "name": "author",
                    "description": {
                        "en": "Author object {name, email, date?}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "create_branch",
            "description": {
                "en": "Create a branch from another branch, defaulting to the repo default branch. Needs a token."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "new_branch",
                    "description": {
                        "en": "New branch name."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "from_branch",
                    "description": {
                        "en": "Source branch. Default is the repo default branch."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "list_branches",
            "description": {
                "en": "List branches."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "protected",
                    "description": {
                        "en": "Only protected or only unprotected branches."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "list_commits",
            "description": {
                "en": "List commits."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sha",
                    "description": {
                        "en": "Branch, tag, or SHA to start from."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "path",
                    "description": {
                        "en": "Only commits touching this path."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "author",
                    "description": {
                        "en": "Author login or email."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "committer",
                    "description": {
                        "en": "Committer login or email."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "since",
                    "description": {
                        "en": "ISO 8601 timestamp."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "until",
                    "description": {
                        "en": "ISO 8601 timestamp."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "list_releases",
            "description": {
                "en": "List releases."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "dispatch_workflow",
            "description": {
                "en": "Dispatch a GitHub Actions workflow_dispatch build. Requires a token with Actions write access. Check list_workflow_runs first and do not dispatch again while a run is in progress if the workflow cancels superseded runs. Returns dispatched proof; poll list_workflow_runs for the run."
            },
            "parameters": [
                {"name": "owner", "description": {"en": "Repository owner. Default is the configured default owner."}, "type": "string", "required": false},
                {"name": "repo", "description": {"en": "Repository name. Default is the configured default repo."}, "type": "string", "required": false},
                {"name": "workflow_id", "description": {"en": "Workflow file name such as android-english-build.yml, or numeric workflow id as text."}, "type": "string", "required": true},
                {"name": "ref", "description": {"en": "Branch or tag ref to run."}, "type": "string", "required": true},
                {"name": "inputs_json", "description": {"en": "Optional flat JSON object string of workflow inputs."}, "type": "string", "required": false}
            ]
        },
        {
            "name": "list_workflow_runs",
            "description": {
                "en": "List GitHub Actions workflow runs, for checking build status."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured default owner."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured default repo."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "actor",
                    "description": {
                        "en": "Actor login."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "branch",
                    "description": {
                        "en": "Branch name."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "event",
                    "description": {
                        "en": "Event name, e.g. workflow_dispatch or push."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "status",
                    "description": {
                        "en": "completed, success, failure, in_progress, queued, and the other run statuses."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "created",
                    "description": {
                        "en": "Created date filter, e.g. >=2026-12-01."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "head_sha",
                    "description": {
                        "en": "Head SHA filter."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "exclude_pull_requests",
                    "description": {
                        "en": "Exclude runs from pull requests."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "page",
                    "description": {
                        "en": "Page number, default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "per_page",
                    "description": {
                        "en": "Items per page, 1-100. Default is the configured page size (30)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "apply_local_replace",
            "description": {
                "en": "Replace a snippet in a local file with Tools.Files.apply."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "Local file path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "old",
                    "description": {
                        "en": "Old content snippet to replace."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "new",
                    "description": {
                        "en": "New content snippet."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "environment",
                    "description": {
                        "en": "android or linux. Default is the configured environment (android)."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "apply_local_delete",
            "description": {
                "en": "Delete a snippet from a local file with Tools.Files.apply."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "Local file path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "old",
                    "description": {
                        "en": "Content snippet to delete."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "environment",
                    "description": {
                        "en": "android or linux. Default is the configured environment (android)."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "overwrite_local_file",
            "description": {
                "en": "Overwrite a local file, deleting it first if it exists."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "Local file path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "content",
                    "description": {
                        "en": "Full file content."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "environment",
                    "description": {
                        "en": "android or linux. Default is the configured environment (android)."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "terminal_exec",
            "description": {
                "en": "Run a command in a persistent terminal session, for git and gh work next to the API tools."
            },
            "parameters": [
                {
                    "name": "command",
                    "description": {
                        "en": "Command to execute."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "session_name",
                    "description": {
                        "en": "Session name. Default is the configured session (github_tools_session)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Foreground wait in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "close",
                    "description": {
                        "en": "Close the session after execution. Default false."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "main",
            "description": {
                "en": "Connectivity self-test: fetch a repo, search, list issues and PRs, read a file. Write checks run only with enable_write true, on a throwaway branch."
            },
            "parameters": [
                {
                    "name": "owner",
                    "description": {
                        "en": "Repository owner. Default is the configured owner or octocat."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repo",
                    "description": {
                        "en": "Repository name. Default is the configured repo or Hello-World."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "query",
                    "description": {
                        "en": "Search keyword. Default operit."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "path",
                    "description": {
                        "en": "File path to read. Default is the first README in the root."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "issue_number",
                    "description": {
                        "en": "Issue to read comments from."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "pull_number",
                    "description": {
                        "en": "PR to read, and to merge when enable_write."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "enable_write",
                    "description": {
                        "en": "Also run write checks: branch, file create, patch, delete, issue, comment, PR. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "pr_head",
                    "description": {
                        "en": "Head branch for the write PR check."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "pr_base",
                    "description": {
                        "en": "Base branch for the write PR check."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "get_github_settings",
            "description": {
                "en": "Show every GitHub default. The token is masked: has_token, token_source, and a last-4 hint only."
            },
            "parameters": []
        },
        {
            "name": "update_github_settings",
            "description": {
                "en": "Change GitHub settings. Only fields given change. Every option is exposed, none is hidden."
            },
            "parameters": [
                {
                    "name": "token",
                    "description": {
                        "en": "Personal access token. Empty string leaves the stored token unchanged, use clear_token to remove it."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "clear_token",
                    "description": {
                        "en": "Remove the stored token. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "api_base_url",
                    "description": {
                        "en": "API base URL, empty for api.github.com or the GITHUB_API_BASE_URL env value. Use https://HOST/api/v3 for GitHub Enterprise."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "user_agent",
                    "description": {
                        "en": "User-Agent header."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "api_version",
                    "description": {
                        "en": "X-GitHub-Api-Version header value."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Request timeout, 1000-300000 ms."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "default_per_page",
                    "description": {
                        "en": "Default page size, 1-100."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "default_owner",
                    "description": {
                        "en": "Default owner when a call omits owner, empty for none."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "default_repo",
                    "description": {
                        "en": "Default repo when a call omits repo, empty for none."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "include_pull_requests",
                    "description": {
                        "en": "list_issues keeps pull requests by default."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "merge_method",
                    "description": {
                        "en": "merge, squash, or rebase."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "pull_request_draft",
                    "description": {
                        "en": "create_pull_request opens drafts by default."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "terminal_session_name",
                    "description": {
                        "en": "terminal_exec session name."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "terminal_timeout_ms",
                    "description": {
                        "en": "terminal_exec wait, 1000-3600000 ms."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "local_environment",
                    "description": {
                        "en": "android or linux, for the local file tools."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        }
    ]
}
*/
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const config_js_1 = require("../config.js");
const gh = __importStar(require("../github.js"));
function fileDeps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
async function deps() {
    const config = await (0, config_js_1.loadGithubConfig)(fileDeps());
    return {
        config,
        getEnv: (name) => getEnv(name),
        http: async (request) => {
            const response = await Tools.Net.http({
                url: request.url,
                method: request.method,
                headers: request.headers,
                body: request.body,
                connect_timeout: request.timeoutMs,
                read_timeout: request.timeoutMs,
                follow_redirects: true,
            });
            const headers = {};
            for (const [key, value] of Object.entries(response.headers ?? {})) {
                headers[key.toLowerCase()] = String(value);
            }
            return {
                status: response.statusCode,
                statusMessage: response.statusMessage ?? "",
                headers,
                body: response.content ?? "",
            };
        },
        terminalCreate: async (sessionName) => {
            const session = await Tools.System.terminal.create(sessionName);
            return { sessionId: session.sessionId };
        },
        terminalExec: (sessionId, command, timeoutMs) => Tools.System.terminal.exec(sessionId, command, timeoutMs),
        terminalClose: (sessionId) => Tools.System.terminal.close(sessionId),
        // The Operit 2 host Files API has no environment argument; linux
        // paths live under the /virtual/linux mount, same mapping as
        // Extended File Tools.
        filesApply: async (path, type, old, next, environment) => {
            const resolved = environment === "linux" && !path.startsWith("/virtual/")
                ? "/virtual/linux" + (path.startsWith("/") ? path : "/" + path)
                : path;
            return Tools.Files.apply(resolved, type, old, next);
        },
        filesExists: async (path, environment) => {
            const resolved = environment === "linux" && !path.startsWith("/virtual/")
                ? "/virtual/linux" + (path.startsWith("/") ? path : "/" + path)
                : path;
            return Tools.Files.exists(resolved);
        },
        filesDelete: async (path, environment) => {
            const resolved = environment === "linux" && !path.startsWith("/virtual/")
                ? "/virtual/linux" + (path.startsWith("/") ? path : "/" + path)
                : path;
            return Tools.Files.deleteFile(resolved, true);
        },
        filesWrite: async (path, content, environment) => {
            const resolved = environment === "linux" && !path.startsWith("/virtual/")
                ? "/virtual/linux" + (path.startsWith("/") ? path : "/" + path)
                : path;
            return Tools.Files.write(resolved, content);
        },
    };
}
function wrap(handler) {
    return (params) => handler(params ?? {}).then((result) => { complete({ success: true, data: result }); }, (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); });
}
function tool(fn) {
    return wrap(async (params) => fn(await deps(), params));
}
async function getSettings() {
    const config = await (0, config_js_1.loadGithubConfig)(fileDeps());
    return (0, config_js_1.maskedGithubConfig)(config, (name) => getEnv(name));
}
async function updateSettings(params) {
    const stored = await (0, config_js_1.loadGithubConfig)(fileDeps());
    const next = { ...stored };
    if (typeof params.token === "string" && params.token.trim() !== "")
        next.token = params.token.trim();
    if (params.clear_token === true)
        next.token = "";
    if (typeof params.api_base_url === "string")
        next.apiBaseUrl = params.api_base_url;
    if (typeof params.user_agent === "string")
        next.userAgent = params.user_agent;
    if (typeof params.api_version === "string")
        next.apiVersion = params.api_version;
    if (typeof params.timeout_ms === "number")
        next.timeoutMs = params.timeout_ms;
    if (typeof params.default_per_page === "number")
        next.defaultPerPage = params.default_per_page;
    if (typeof params.default_owner === "string")
        next.defaultOwner = params.default_owner;
    if (typeof params.default_repo === "string")
        next.defaultRepo = params.default_repo;
    if (typeof params.include_pull_requests === "boolean")
        next.includePullRequests = params.include_pull_requests;
    if (typeof params.merge_method === "string")
        next.mergeMethod = params.merge_method;
    if (typeof params.pull_request_draft === "boolean")
        next.pullRequestDraft = params.pull_request_draft;
    if (typeof params.terminal_session_name === "string")
        next.terminalSessionName = params.terminal_session_name;
    if (typeof params.terminal_timeout_ms === "number")
        next.terminalTimeoutMs = params.terminal_timeout_ms;
    if (typeof params.local_environment === "string")
        next.localEnvironment = params.local_environment;
    const normalized = (0, config_js_1.normalizeGithubConfig)(next);
    await (0, config_js_1.saveGithubConfig)(fileDeps(), normalized);
    return (0, config_js_1.maskedGithubConfig)(normalized, (name) => getEnv(name));
}
exports.search_repositories = tool(gh.searchRepositories);
exports.search_code = tool(gh.searchCode);
exports.get_repository = tool(gh.getRepository);
exports.get_authenticated_user = tool((d) => gh.getAuthenticatedUser(d));
exports.rate_limit = tool((d) => gh.rateLimit(d));
exports.list_issues = tool(gh.listIssues);
exports.create_issue = tool(gh.createIssue);
exports.comment_issue = tool(gh.commentIssue);
exports.list_issue_comments = tool(gh.listIssueComments);
exports.list_pull_requests = tool(gh.listPullRequests);
exports.create_pull_request = tool(gh.createPullRequest);
exports.get_pull_request = tool(gh.getPullRequest);
exports.merge_pull_request = tool(gh.mergePullRequest);
exports.get_file_content = tool(gh.getFileContent);
exports.create_or_update_file = tool(gh.createOrUpdateFile);
exports.patch_file_in_repo = tool(gh.patchFileInRepo);
exports.delete_file = tool(gh.deleteFile);
exports.create_branch = tool(gh.createBranch);
exports.list_branches = tool(gh.listBranches);
exports.list_commits = tool(gh.listCommits);
exports.list_releases = tool(gh.listReleases);
exports.list_workflow_runs = tool(gh.listWorkflowRuns);
exports.dispatch_workflow = tool(gh.dispatchWorkflow);
exports.apply_local_replace = tool(gh.applyLocalReplace);
exports.apply_local_delete = tool(gh.applyLocalDelete);
exports.overwrite_local_file = tool(gh.overwriteLocalFile);
exports.terminal_exec = tool(gh.terminalExec);
exports.main = tool(gh.githubSelfTest);
exports.get_github_settings = wrap(getSettings);
exports.update_github_settings = wrap(updateSettings);
