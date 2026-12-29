import { defineConfig } from 'vitepress'

/* The project's name stands here alone: the start page, the browser's tab and all links take it from here. */
const name = 'Student Dashboard'
const line = 'Your semester on one screen'
const repo = 'https://github.com/Stech-Design-Co/student-dashboard'
/* The folder on the web server: GitHub Pages names it after the repo. */
const base = `/${repo.split('/').pop()}/`

/* A heading's address as GitHub makes it, so a link into a guide works in both places. */
const slugify = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')

/* "Connect an agent" is where people type a key. So the page may load from this site and send data to it, and nowhere else. */
const rules = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'none'; base-uri 'self'; object-src 'none'"

export default defineConfig({
  title: name, description: `${line}, on your own machine.`, lang: 'en-US',
  base, cleanUrls: true, appearance: 'dark',
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}icon.svg` }], ['meta', { name: 'referrer', content: 'no-referrer' }]],
  transformHead: () => [['meta', { 'http-equiv': 'Content-Security-Policy', content: rules }]], // only in the built site: the dev server needs more
  markdown: { anchor: { slugify }, theme: { light: 'github-light', dark: 'vesper' } },
  transformPageData(page) {
    if (page.relativePath !== 'index.md') return
    page.titleTemplate = line
    page.frontmatter.hero.name = name
    page.frontmatter.hero.text = `${line}.`
    page.frontmatter.hero.actions.push({ theme: 'alt', text: 'GitHub', link: repo })
  },
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/getting-started', activeMatch: '/(getting-started|imports|claude-usage)' },
      { text: 'Agents', link: '/connect', activeMatch: '/(connect|agents)' },
      { text: 'Hosting', link: '/self-hosting' },
      { text: 'Developing', link: '/dev' },
    ],
    sidebar: [
      { text: 'Guide', items: [{ text: 'Getting started', link: '/getting-started' }, { text: 'Import and export', link: '/imports' }, { text: 'Claude usage', link: '/claude-usage' }] },
      { text: 'Agents', items: [{ text: 'Connect an agent', link: '/connect' }, { text: 'What agents can do', link: '/agents' }] },
      { text: 'Hosting', items: [{ text: 'Hosting it yourself', link: '/self-hosting' }] },
      { text: 'Developing', items: [{ text: 'Running it locally', link: '/dev' }] },
    ],
    outline: { level: [2, 3], label: 'On this page' },
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: repo }],
    editLink: { pattern: `${repo}/edit/main/docs/:path`, text: 'Edit this page on GitHub' },
    footer: { message: 'AGPL-3.0', copyright: 'Alpha: expect rough edges' },
  },
})
