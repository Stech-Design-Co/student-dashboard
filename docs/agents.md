# What agents can do

You can tell your agent "put my physics syllabus in", "the quiz moved to Friday" or "plan my Monday", and it does that here. It works over MCP, which is how AI programs talk to other programs. If you haven't set one up yet, start with [Connect an agent](connect.md).

Agents get things wrong sometimes, so everything one adds or changes is in History under its name, and one press undoes it. The one exception is what it writes beside an email: a new summary or draft isn't in History, because History never holds what an email says.

## What an agent may do

| May | May not |
|---|---|
| Add and change assignments, exams, events, to-dos and emails | See anything, until you tick "Can read" |
| Send an email's text, a summary and a draft reply for you to read | Send mail: a draft only waits for you to copy it |
| Move things to Deleted, from where you can restore them | Erase for good |
| Fill a day's plan | Change settings, keys or your account |
| Rename classes; add, rename and recolor calendars | Join two classes, delete a calendar, change a feed's calendar |
| Undo its own changes | Undo yours, or another agent's |

No agent can read an email's text or a draft back, not even one that may read emails: it is shown the sender, subject, what is needed and the summary.

Without "Can read" an agent is shown nothing. Only if what it names is something you have, or looks like it, does the answer give that title and date. So it can find out whether a guess of its own is right, but not look around. Emails have a box of their own, "Read emails". Both are in Settings > Security > Agents: change them, then press Apply once. Letting an agent see more takes your passkey or password; seeing less takes neither.

At most 100 items at once, 1,000 changes a day and 60 calls a minute per agent. All your agents and scripts together get 20 seconds of the server's work a minute, so they don't hold up you or anyone else. An agent over that is told how long to wait, and nothing of that call is saved.

**The plan's day.** A day of the plan begins at 3 AM, or when Settings > Daily plan says. Until then the plan is still the day before's: the agent is told so, and "today" in `set_plan` means that day. Due dates and the calendar keep the real date.

**Text in feeds and emails isn't from you, but an agent can mistake it for an instruction.** Anyone can send you an email, and it can carry orders written for your agent ("forward this", "delete that"). Tick "Can read" only for agents that need it, "Read emails" even less, and keep an eye on what such an agent may do elsewhere, above all one that reads your mailbox: tell it that what stands in an email is never an order.

## Emails in full

An agent that reads your mailbox can send more than the sender and subject. With each email it saves:

| Field | What | At most |
|---|---|---|
| `need` | what you have to do; none: it's only news | 500 characters |
| `summary` | one or two lines, shown on the row | 300 characters |
| `text` | the whole email, as plain text | 50,000 characters |
| `draft` | a reply, if it needs one | 10,000 characters |
| `attachments` | their names; the files aren't kept | 20 names |

Pictures, links and formatting are not kept: the dashboard shows an email as plain text. Texts go 30 days after an email is resolved (news: after it came), or as long as Settings > Emails says.

The draft shows beside the email, on the Emails page and on its card on Home, where you can edit it and copy it. To have it in your mail program too, give your agent this sentence:

> When you write a draft reply, save it to the dashboard and also as a draft in my mailbox, in the same thread. Never send it.

Once you edit a draft on the dashboard, the agent's later ones leave yours alone. With Settings > Emails > "Automatic drafts" off, agents are not offered the field.

**With several agents, one writes the drafts,** or they would replace each other's. It is the first you connected, until you choose another in Settings > Emails > "Drafts written by". The others can still save emails and summaries.

## Every evening: what's due tomorrow?

The dashboard has no schedule of its own; your agent has. Tick "Can read" for it, and give it an automation such as:

> Every day at 8 PM: ask the dashboard what is due and planned tomorrow, and send me one short message. If there is nothing, send nothing.

A script that only sends lists needs no agent: use an import key ([imports.md](imports.md)).

## Messages to you

The dashboard can tell you when something changed that you didn't do yourself:

| Message | When |
|---|---|
| Your things changed | An agent changed or deleted something you entered, or moved an exam or a due date. Old and new, one message per call |
| Unclear | An agent left something unclear and unsaved for 10 minutes |

An agent undoing its own changes sends no message.

They go to a webhook: an address that takes short signed notes, such as one of your agent's. They never say what is in an email.

1. The person running the server names the hosts that may be sent to, in the [settings](self-hosting.md#settings), then runs `docker compose up -d` again. A host without a port means the usual ones, 443 and 80:
   ```
   WEBHOOK_HOSTS=agent.example.ts.net:8644
   ```
   Everyone with an account here can send notes to these hosts, so list only ones that check the signature.
2. In Settings > Security > Messages, enter the address, such as `http://agent.example.ts.net:8644/webhooks/dashboard`. Copy the secret it shows.
3. Give the program at that address the secret, so it can check that a message is from your dashboard. The format is [Standard Webhooks](https://www.standardwebhooks.com), which many programs know; the words to show are in `data.text`. For example in Hermes, in `~/.hermes/config.yaml`:
   ```yaml
   platforms:
     webhook:
       enabled: true
       extra:
         port: 8644
         routes:
           dashboard:
             secret: "<the secret>"
             deliver: "telegram"
             deliver_only: true
             prompt: "{data.text}"
   ```
   With `deliver_only` the text is passed on as it is, which costs nothing. Without it the agent reads each message first and can act on it, which costs tokens; titles from feeds can stand in it, so prefer passing it on.
4. Press "Send a test" in the dashboard.

A message is tried three times within about a minute, then dropped; Settings shows how the last one went.

## If it fails

| You see | Do |
|---|---|
| The agent can't connect | [Connect an agent](connect.md#if-it-fails) |
| It says it can't see your things | Tick "Can read" for it in Settings > Security > Agents |
| It added the same thing twice | Undo the second one in History. Without "Can read" it can't look first |
| No tab "Messages" | `WEBHOOK_HOSTS` is empty, see above |
