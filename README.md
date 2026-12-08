# DeadlineBoard

Shared deadlines for student groups. A Telegram bot, a website and a read-only Telegram Web App use one PostgreSQL database.

Author: Javoxir Yusupov. Database Systems and Application Development, CAU.

## What it does

- Groups with subgroups: one group per course, one subgroup per subject.
- Roles: owner, teacher, student. A teacher can get owner status (all owner rights except deleting the group and managing roles).
- Students add assignments; a teacher or the owner confirms them.
- Edit and delete with permission checks. Every change is saved in the history.
- Reminders in the bot (for example 1 day and 3 hours before), with quiet hours.
- Website: a short landing page at `/` and the board at `/board`. The board is one page: deadlines, groups and every assignment load in one request, and the parts switch without a reload.
- Telegram Web App at `/app`: the same board, read only.

Each user has a time zone. By default it is taken from the device when the website or the Web App is opened (Tashkent before that). It can be set by hand on the Settings page of the board or with `/timezone` in the bot. The database stores all times in UTC.

## Setup

You need Node.js 22 or newer and PostgreSQL 16 or newer.

```bash
npm install
cp .env.example .env
```

Edit `.env`:

- `DATABASE_URL`: connection string, for example `postgres://postgres:YOUR_PASSWORD@localhost:5432/deadlineboard`
- `BOT_TOKEN`: token from @BotFather (leave empty to run only the website)
- `PUBLIC_URL`: address of the website. The Web App needs an https address.
- `SESSION_SECRET`: long random text
- `DATABASE_SSL`: `1` for a hosted database that needs SSL, `0` for local
- `DEV_LOGIN`: `1` allows `/dev-login?tg=<telegram id>` for local checks, keep `0` otherwise

Create the database once, then create the tables and load the sample data:

```bash
createdb -U postgres deadlineboard
npm run db:setup
npm run db:seed
```

`npm run db:reset` drops all tables and creates them again with the sample data.

## Run

```bash
npm start
```

In the bot send `/start`. Use `/login` to get a link to the website and `/app` to open the Web App.

For the Web App, Telegram needs an https address. For a local demo use a tunnel, for example `cloudflared tunnel --url http://localhost:3000`, and put the address in `PUBLIC_URL`.

## Deploy

The repository has a `render.yaml` for Render (free web service). Use any PostgreSQL 15 or newer with SSL, for example Supabase.

1. Create the database and run the scripts once from your computer:
   `DATABASE_URL=<connection string> DATABASE_SSL=1 node src/setup-db.js seed`
2. On Render create a Blueprint from this repository and set `DATABASE_URL`, `BOT_TOKEN` and `PUBLIC_URL` (the address Render gives, https).
3. A free service sleeps without visits; ping `/health` every 5 minutes so the bot and the reminders keep running.

## Database scripts

Open them in pgAdmin Query Tool (connected to the `deadlineboard` database):

- `db/schema.sql`: tables, constraints, triggers and functions
- `db/seed.sql`: sample users, groups and assignments
- `db/queries.sql`: six queries Q1 to Q6 (run one at a time)
- `db/tests.sql`: tests T1 to T14 of the constraints and triggers; they run inside a transaction and roll back

## Tests

```bash
npm test
```

The tests create a temporary database. Set `TEST_DATABASE_URL` to a connection string with the right to create databases (default `postgres://postgres@localhost:54333/postgres`).

## Bot commands

`/groups /newgroup /newsubgroup /join /add /list /show /edit /delete /confirm /history /members /role /owner /deletegroup /remind /reminders /unremind /quiet /timezone /login /app /help`

## Demo

See `docs/demo.md`.
