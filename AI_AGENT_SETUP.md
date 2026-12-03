# FlowDesk AI Agent — RAG setup

The AI page (`/#/ai`) is the single FlowDesk assistant. It answers questions
from a MongoDB Atlas Vector Search index of your workspace data and uploaded
documents, and it can create, update, or delete records after you approve a
preview card. Everything runs on local Ollama — no cloud API key is needed.

## 1. Install Ollama

Install Ollama from <https://ollama.com/download>, make sure it is running
(`ollama serve`), then pull both models:

```bash
ollama pull qwen2.5:0.5b
ollama pull nomic-embed-text
```

Alternatively open the AI page and click **Setup** in the bottom of the
"Your chats" panel; that downloads both configured models.

## 2. Configure the server

In `server/.env`:

```env
OLLAMA_URL=http://127.0.0.1:11434
AI_OLLAMA_MODEL=qwen2.5:0.5b
AI_OLLAMA_EMBED_MODEL=nomic-embed-text
AI_EMBED_DIMENSIONS=768
AI_VECTOR_INDEX=flowdesk_vector_index
```

`qwen2.5:0.5b` is a small instruction-tuned model (~400 MB);
`nomic-embed-text` supplies local 768-dimensional semantic retrieval. Both are
documented in `server/.example.env`.

## 3. MongoDB Atlas Vector Search

For production, point `MONGODB_URI` at your Atlas cluster and create the index:

```bash
cd server
npm run ai:vector-index
```

Equivalent Atlas JSON editor definition:

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
    { "type": "filter", "path": "tenantId" },
    { "type": "filter", "path": "source" }
  ]
}
```

A plain local MongoDB does not support `$vectorSearch`; the server then falls
back to in-process cosine similarity over the same stored vectors. The AI page
footer shows `Atlas` or `Local` and the indexed chunk count.

## 4. Index your knowledge

Click **Rebuild index** in the AI page's *Knowledge base* panel (or
`POST /api/ai/ingest/reindex`). This embeds tasks, projects, sprint boards,
leads, companies, partners, and CRM databases, scoped to the signed-in user.

Use **Add document** to upload a PDF, DOCX, XLSX/XLS, CSV, TXT, MD, or JSON
file. Uploads are stored in GridFS/Files, extracted, chunked, embedded, and
indexed. Remove one from the index with its trash button, or
`DELETE /api/ai/ingest/document/file/:attachmentId`.

To seed your own JSON knowledge base, use the generic seed script (it has no
hardcoded dataset; `server/seed/flowdesk_knowledge.json` is a small example):

```bash
cd server
npm run build
npm run ai:seed -- --file ./seed/flowdesk_knowledge.json --replace
```

Options: `--file <path>`, `--title-field <key>` (default `title`),
`--id-field <key>` (default `id`), `--source <source>` (default `note`),
`--tenant <id>` (defaults to the first tenant), `--replace`.

## 5. Using the agent

Ask a question for a grounded answer (answers reveal character by character,
with source chips), or describe an action. Every change is shown as an
editable preview card and is only written after **Approve**.

| Area | Create | Update | Delete |
| --- | --- | --- | --- |
| Tasks | ✓ | status, priority, due date, description, assignee | ✓ |
| Projects | ✓ | status, priority, due date, description | ✓ |
| Sprint boards | ✓ | status, description | ✓ |
| CRM leads | ✓ | status, priority, follow-up, note | ✓ |
| Companies | ✓ | status, industry, contact details | ✓ |
| Channel partners | ✓ | phone, email, purpose, description | ✓ |
| CRM databases | ✓ | purpose, description | ✓ |
| Field visits | ✓ | outcome, meeting notes | — |
| Teams | ✓ | — | — |

Example prompts:

- “Create a high priority task called Prepare quarterly report assigned to me, due tomorrow”
- “Mark the task Website redesign as completed”
- “Add a lead called Rahul Sharma at Acme Corp”
- “Change the lead Acme Corp status to connected and add a note: called today”
- “Schedule a field visit with partner Delta Associates tomorrow at 11am”
- “How many projects are in my workspace?”

Permissions and tenant scoping are enforced when the preview is executed, and
each approved action writes an `ActivityLog` entry.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/ai/status` | Ollama reachability, installed models, vector index stats |
| `POST` | `/api/ai/pull` | Download chat + embedding models |
| `POST` | `/api/ai/ask` | Stateless RAG: `{ "query": "..." }` → `{ answer, sources, provider }` (`400 { error }` if query missing) |
| `POST` | `/api/ai/agent/chat` | Conversational turn: RAG answer or tool proposal |
| `POST` | `/api/ai/agent/execute` | Execute an approved proposal |
| `GET` | `/api/ai/agent/tools` | Tools allowed for the signed-in role |
| `GET` | `/api/ai/agent/status` | Vector store provider and indexed counts |
| `POST` | `/api/ai/ingest/reindex` | Re-index workspace records |
| `POST` | `/api/ai/ingest/document` | Upload and index a document |
| `POST` | `/api/ai/ingest/document/:id` | Index an existing attachment |
| `GET` | `/api/ai/ingest/documents` | Indexed files and store stats |
| `DELETE` | `/api/ai/ingest/document/:source/:refId` | Remove indexed chunks |

The legacy `/api/ai/chat`, `/api/ai/tasks`, `/api/ai/field-visits`,
`/api/ai/options`, `/api/buddy`, and the floating Buddy widget were removed —
the agent above replaces them.

Docker Compose is configured to reach Ollama on the host at
`http://host.docker.internal:11434`. If Ollama runs elsewhere, update the
server's `OLLAMA_URL` in `docker-compose.yml`.
