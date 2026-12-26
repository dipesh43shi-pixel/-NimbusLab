# NimbusLab

## 1. Project overview

Dipesh Chaudhary · 2500320100466 · CSE 14 · ABES Engineering College  
Problem 1 — NimbusLab, a mini IaaS console

Simulate lab VMs, allocate shared compute resources and charge tenants for running time.

## 2. System parameters

See [lib/config.js](lib/config.js). Four physical hosts each supply 16 cores × 1.5 = 24 virtual CPUs and 32 GB of RAM. Total capacity is 96 vCPU and 128 GB. Memory is never overcommitted. Default Best-Fit minimises the sum of free CPU and RAM fractions among feasible hosts. Ties use host order. First-Fit takes the first feasible host. Both wake powered-off hosts on demand. Images include Ubuntu, Debian, Fedora and Rocky Linux.

Billing is ₹3 per vCPU-hour plus ₹0.50 per GB-hour. Each start opens an interval. Stop or termination closes it. Migration keeps the interval open. A 2 vCPU, 4 GB VM running for 30 minutes costs ₹4. Consolidation tries to pack large VMs first and only executes moves with enough space. The estimate of 65 W per powered-down idle host is illustrative. One hour at 65 W saves 0.065 kWh. The heatmap stores the last 16 changes, not fixed time samples.

## 3. Technical architecture

![Cloud architecture](architecture.png)

| Layer | Service model | Reason |
|---|---|---|
| Browser UI | Vercel Hobby static hosting, PaaS | Serves HTML, CSS and JS over HTTPS |
| Backend | Vercel Functions, FaaS within PaaS | Executes Node.js requests on demand |
| Database | Neon PostgreSQL, managed DBaaS within PaaS | Durable transactional state shared across invocations |
| Source | GitHub Free, SaaS | Version history and deployment integration |
| Object storage | None | No file uploads are required |

Public cloud deployment. The lab simulates IaaS and a hypervisor in software. No actual guest OS boots. The API checks a signed four-hour HttpOnly session and enforces ownership on the server. Production state lives in PostgreSQL. A row lock serialises writes to prevent two requests from reserving the same capacity. Refresh reads the latest state. The local SQLite preview is separate.

## 4. Proof of zero cost

NimbusLab uses Vercel Hobby for hosting and functions, Neon Free for PostgreSQL in Singapore and GitHub Free for source control. This setup requires no payment card or paid subscription. The rupee amounts in the console are simulated lab charges.

## 5. Scaling to 800 users

A static frontend can serve many readers. Functions scale out, but simultaneous writes queue on one PostgreSQL row. Repeated bill scans and full JSON rewrites grow expensive. To handle 800 users, separate hosts, VMs and indexed events into tables, lock only affected hosts in a consistent order, pool connections, paginate reads and maintain per-tenant billing summaries. Rate-limit login attempts. More functions alone cannot solve database contention. This demo has no 800-user load test.

## 6. Setup and API

Use Node.js 24. Run `node local.js` in the project root for an offline rehearsal. Open http://127.0.0.1:3000 and use the temporary passwords printed in the terminal. Close with Ctrl+C. The next run keeps preview.sqlite and rotates the passwords. Run `npm test` for engine checks.

For PostgreSQL run `npm ci`, copy .env.example to .env and set the five variables below. Run `npm start`. For deployment, import the GitHub repository into Vercel with the Other preset, use the project root and set the same variables in production before deploying. The API creates the table on the first successful sign-in.

- DATABASE_URL — pooled Neon PostgreSQL connection string with TLS.
- SESSION_SECRET — random secret, at least 32 bytes.
- ADMIN_PASSWORD, PYTHON_PASSWORD, SYSTEMS_PASSWORD — three distinct random demo passwords.

Keep secrets out of Git. Share evaluator credentials privately. Vercel provides VERCEL_GIT_COMMIT_SHA for Git deployments. Verify its first seven characters against GitHub. The local value is "local".

Send JSON with Content-Type application/json. After login retain the nl cookie. IDs are integers. Successful writes return the visible dashboard data. Failures return an error string with status 400, 401, 403, 404, 415 or 503.

| Method and path | Body or result |
|---|---|
| GET /health | Public roll_no, problem and commit. Does not test database connectivity. |
| POST /api/login | {"user":"python","password":"<private password>"} — accounts admin, python, systems |
| POST /api/logout | {} clears the session cookie |
| GET /api/state | Role-filtered console data, last 100 visible events and bills |
| GET /api/hosts | Admin capacity and free resource counts |
| GET /api/vms | Visible VMs |
| POST /api/vms | {"name":"lab-01","tenant":"python","cpu":2,"ram":4,"image":"Ubuntu 24.04"} |
| PATCH /api/vms/{id} | {"action":"stop"}, {"action":"start"}, {"action":"terminate"} or admin {"action":"migrate","target":2} |
| GET /api/tenants/{id}/bill | Replace id with python or systems. Returns running milliseconds, rates and costs in rupees |
| POST /api/policy | Admin {"policy":"First-Fit"} or {"policy":"Best-Fit"} |
| POST /api/consolidate | Admin {} packs workloads and powers off idle hosts |

### Quick evaluation

1. Sign in as `admin` with the test credentials supplied privately in the submission form.
2. Create an Ubuntu VM for `python` with 8 vCPU and 12 GB RAM. On an empty pool, Host 01 should have 16 vCPU and 20 GB left. Refresh and check that the VM is still listed.
3. Migrate to another host with room. Open Activity to inspect the source and destination.
4. Stop the VM and refresh Billing twice. Its charge should stay constant while stopped. Restart it to resume billing at ₹30 per hour.
5. Request 33 GB RAM. The scheduler should reject it because no host has more than 32 GB.

## 7. Important links

- [Live console](https://nimbuslab-dipesh.vercel.app/)
- [Backend health and deployed commit](https://nimbuslab-dipesh.vercel.app/health)
- [Public GitHub repository](https://github.com/dipesh43shi-pixel/-NimbusLab)
- [Demo video · 2 min 6 s · captioned local walkthrough](https://drive.google.com/file/d/1_byrtlntklSnDRkm2wFbDPRYSVRpoCqw/view?usp=sharing)
- [Architecture diagram (PNG)](architecture.png)

## 8. Declaration

I configured Neon and Vercel, pushed the project from my GitHub account, deployed the console and tested the admin login and VM creation. I used OpenAI ChatGPT and Codex to generate the frontend, backend, scheduling and billing code, tests, architecture diagram, documentation and demo video, and to guide deployment and troubleshooting.
