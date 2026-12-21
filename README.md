# FlowDesk

FlowDesk is a real-time task and project management platform, similar in spirit to Jira, that helps teams plan, assign, prioritize and track work from start to finish. It organizes tasks and assignments with boards, priorities, comments and activity logs, and gives managers reports on workload, project health and team activity. With built-in chat, shared calendars, canvas notes and file management, plus CRM and field visit modules, it keeps both the work and the conversations around it in one place. Built with React, TypeScript, Node.js and MongoDB, FlowDesk is available on the web and as a desktop app.

<div align="center">

![TypeScript](https://img.shields.io/badge/TypeScript-100%25-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Version](https://img.shields.io/badge/Version-4.2.0-blue?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)
![Status](https://img.shields.io/badge/Status-Active-brightgreen?style=flat-square)

</div>

## Table of Contents
- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Core Features](#core-features)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Architecture Notes](#architecture-notes)
- [Contributing](#contributing)

The repository is now open for community contributions via issues and pull requests.
For sensitive/internal deployment details, contact the maintainer.

## Landing Page Ui
<img width="1642" height="952" alt="image" src="https://github.com/user-attachments/assets/6417054b-7052-44ff-96ac-bd49e8fb29d2" />

## Dashboard
<img width="1647" height="949" alt="image" src="https://github.com/user-attachments/assets/cc35a445-bcf0-4b36-b288-1c65325a790b" />

<p align="center">
  <a href="#-features">Features</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-tech-stack">Tech Stack</a> •
  <a href="#-getting-started">Getting Started</a> •
  <a href="#-contributing">Contributing</a>
</p>

---

## ✨ Features

> Click a section to expand it.

<details open>
<summary><b>📋 Projects & Tasks</b></summary>
<br>

- Assignments, boards and priorities
- Comments and activity logs
- Real-time task updates

</details>

<details>
<summary><b>CRM</b></summary>
<br>

- Leads, lead databases and partners
- Case files and loan products
- Dial queue, schedules and conversion overview

</details>

<details>
<summary><b>Field Operations</b></summary>
<br>

- Visit check-in and check-out
- Route planning and maps
- Expenses and remarks

</details>

<details>
<summary><b>Collaboration</b></summary>
<br>

- Team chat
- Shared calendars with Google Calendar import
- Canvas notes and file management

</details>

<details>
<summary><b>Reports & Admin</b></summary>
<br>

- Activity, workload, project health and employee tracking reports
- User and team management
- Notifications, bulk email and backups

</details>


## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React, TypeScript, Vite, Tailwind CSS 4, Zustand, TanStack Query |
| **Backend** | Node.js, Express, Mongoose, Socket.IO |
| **Database** | MongoDB |
| **Desktop** | Electron |
| **DevOps** | Docker Compose, GitHub Actions |
| **Testing** | Playwright |

## Getting Started

**Prerequisites:** Node.js 22, MongoDB, and Ollama (for AI features)

```bash
git clone https://github.com/Lakshya52/FlowDesk.git
cd FlowDesk
```

**1. Start the backend**

```bash
cd server
cp .example.env .env    # fill in your values
npm install
npm run dev
```

**2. Start the frontend** (in a new terminal)

```bash
cd client
cp .example.env .env
npm install
npm run dev
```



## Projects Details Page with Kanban view UI
<img width="1630" height="948" alt="image" src="https://github.com/user-attachments/assets/a708573a-3974-4b0a-9820-19ff0f000638" />
<img width="1640" height="950" alt="image" src="https://github.com/user-attachments/assets/41ae1bb3-d826-4e87-b2b3-023cd3ca1eb6" />

## Canvas Page UI
<img width="1642" height="952" alt="image" src="https://github.com/user-attachments/assets/ca2baa56-50fc-4b0b-aae5-b57bc5bc6199" />


## 🤝 Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) first. Report security problems as described in [SECURITY.md](SECURITY.md).

## 📄 License

Released under the [MIT License](LICENSE).

<p align="center"><a href="#flowdesk">⬆ Back to top</a></p>



