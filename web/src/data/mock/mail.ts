import type { MailText } from '../types.ts'

const text = (s: string) => s.trim()
/** The made-up emails in full, by id (fixtures.ts). Every kind the card can show: news, a draft, attachments, and the two states of the draft button. */
export const MAIL: Record<string, MailText> = {
  m1: {
    text: text(`
Hi everyone,

The review session for the thermo midterm has moved to Thursday, 6 to 7:30 PM, in Engineering 204. Same material: chapters 4 to 7, with most of the time on cycles.

Bring the problems you got stuck on. If you can't make it, my notes will be on the course page on Friday.

Dr. Okafor`),
    summary: 'The thermo review moved to Thursday, 6 to 7:30 PM, Engineering 204.', draft: null, draftBy: null, attachments: [],
  },
  m2: {
    text: 'Statics Homework 7 has been graded.\n\nScore: 18 out of 20\n\nYou can see the comments on the assignment page.',
    summary: 'Statics Homework 7: 18 out of 20.', draft: null, draftBy: null, attachments: [],
  },
  m3: {
    text: text(`
Hey Alex,

Can you send me the raw data from Tuesday's lab before Friday? I only have the first two runs, and the third one is the one we need for the uncertainty part.

If you have the photos of the setup too, even better. I'll put the plots together this weekend and send you the draft so you can check the numbers.

Also, do you still want to split the write-up the way we said? I'd do the introduction and the method, you'd do results and discussion.

Thanks!
Priya`),
    summary: 'Priya needs the raw data of the third lab run before Friday, and asks whether you still split the write-up.',
    draft: 'Hi Priya,\n\nHere is the raw data from Tuesday, all three runs. The photos of the setup are in the same folder.\n\nThe split still works for me: you take the introduction and the method, I take results and discussion.\n\nAlex',
    draftBy: 'Hermes', attachments: ['lab-runs-1-2.csv', 'plot-template.xlsx'],
  },
  m4: {
    text: text(`
Dear student,

Registration for spring courses closes on November 15 at 11:59 PM. After that date you need the approval of your advisor and of the instructor to add a course.

Before you register:
- check your holds
- meet your advisor if you have fewer than 60 credits
- have a second choice ready for courses with a waiting list

University Registrar
Example University`),
    summary: 'Spring registration closes November 15, 11:59 PM. Check for holds first.', draft: null, draftBy: 'Hermes', attachments: ['spring-course-list.pdf'],
  },
  m5: {
    text: 'Hello all,\n\nThe project groups are on the course page. Find yours, write to the others this week, and agree on a topic by the end of the month.\n\nProf. Lindqvist',
    summary: null, draft: null, draftBy: null, attachments: [],
  },
  m6: {
    text: 'Hi Alex,\n\nThe internship fair is next week and we still need your RSVP. Please reply to this email with yes or no, and with the two companies you most want to meet.\n\nCareer Services',
    summary: 'Career Services wants a yes or no for the internship fair, and your two favorite companies.', draft: null, draftBy: 'Hermes', attachments: [], asked: 'failed',
  },
}

/** What the made-up agent answers when the draft button asks it. */
const REPLIES: Record<string, string> = {
  m3: MAIL.m3.draft!,
  m1: 'Hi Dr. Okafor,\n\nThanks for letting us know. I will be there on Thursday, and I will bring problems 5.12 and 6.3.\n\nAlex',
  m2: 'Hello,\n\nThank you for grading Homework 7. Could you tell me where I lost the two points on problem 4?\n\nAlex',
  m4: 'Dear Registrar,\n\nI have a hold on my account from last semester. Could you tell me what is missing, so I can register before November 15?\n\nThank you,\nAlex',
  m5: 'Hello Prof. Lindqvist,\n\nI found my group and wrote to the others. We will send you our topic by the end of the month.\n\nAlex',
  m6: 'Hello,\n\nYes, I will be at the internship fair. The two companies I most want to meet are Example Robotics and Example Energy.\n\nAlex',
}

/** It understands the buttons, in its simple way; words of your own get it to start over. */
export function reply(id: string, now: string | null, wish = ''): string | null {
  if (!REPLIES[id]) return null
  const own = (now || REPLIES[id]).split('\n\n'), parts = own.length > 2 ? own : ['Hello,', ...own, 'Alex'], name = parts[0].replace(/^(Hi|Hello|Hey|Dear) ?/, '').replace(/[,!]$/, ''), body = parts.slice(1, -1), join = (hello: string, text: string[], end: string) => [hello, ...text, end].join('\n\n')
  switch (wish) {
    case 'Shorter': return join(parts[0], [body[0].split(/(?<=[.?!]) /)[0]], 'Alex')
    case 'More formal': return join(`Dear ${name || 'all'},`, body, 'Kind regards,\nAlex')
    case 'Friendlier': return join(`Hi${name && ` ${name}`}!`, body, 'Thanks a lot, and see you soon!\nAlex')
    case 'Say no': return join(REPLIES[id].split('\n\n')[0], ['Thank you for your message. I am sorry, but I can’t this time.'], 'Alex')
    case 'Ask a question': return join(REPLIES[id].split('\n\n')[0], ['Thank you for your message. Before I answer: until when do you need to know?'], 'Alex')
    default: return REPLIES[id]
  }
}

/** What a list shows of it: enough for a row. */
export const PREVIEW = 200
export const inList = (id: string): { preview: string | null; summary: string | null; draft: boolean } => {
  const m = MAIL[id]
  return { preview: m?.text?.replace(/\s+/g, ' ').slice(0, PREVIEW) ?? null, summary: m?.summary ?? null, draft: !!m?.draft }
}
