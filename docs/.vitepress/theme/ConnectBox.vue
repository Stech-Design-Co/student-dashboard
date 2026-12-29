<script lang="ts">
/** VitePress puts the same page in anew on the first Back after a link to a heading. What was typed goes over to it, and is gone from here at once. */
let over: { address: string; key: string } | null = null
</script>

<script setup lang="ts">
/* Puts the reader's address and key into the commands of connect.md. Both live in this page alone: never in a link, storage or a request. */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/** What connect.md writes for them. */
const ADDRESS = 'https://my-server.example.ts.net', KEY = '<key>'

const address = ref(''), key = ref('')
/** The address a dashboard sent along (#address=…). It fills in nothing until the reader says that it is theirs: anyone can make such a link. */
const sent = ref('')
const box = ref<HTMLElement>(), field = ref<HTMLInputElement>(), keyField = ref<HTMLInputElement>()

/** Only scheme, host and port, or nothing. It ends up in commands, and browsers take hosts like $(x), so only plain signs may pass. */
function origin(s: string): string {
  s = s.trim()
  const typed = /^https?:\/\//i.test(s), here = /^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(s) // on the server itself it answers without HTTPS
  if (s.includes('@')) return ''
  try {
    const u = new URL(typed ? s : `${here ? 'http' : 'https'}://${s}`), host = u.hostname
    if (!/^([a-z\d.-]+|\[[\da-f:]+\])$/.test(host) || /^https?$/.test(host)) return '' // the second: a slip in "https://"
    if (/^[\d.]+$/.test(host) && !s.includes(host)) return '' // a lone number, which browsers read as an address
    return typed || here || /[.:]/.test(host) ? u.origin : '' // one word can be a name on your network, but only said in full
  } catch { return '' }
}
const place = computed(() => origin(address.value))
const whole = computed(() => (/^sd_[\w-]{43}$/.test(key.value.trim()) ? key.value.trim() : ''))
const said = computed(() => {
  if (address.value.trim() && !place.value) return 'That isn’t an address. It looks like https://my-server.example.ts.net.'
  if (key.value.trim() && !whole.value) return 'That isn’t a whole key. It starts with sd_, has 46 characters and no spaces.'
  if (place.value && whole.value) return 'Filled in everywhere below. Copy the lines for your agent.'
  return 'Both stay in this page and are gone when you leave it.'
})
const wrong = computed(() => ({ address: !!address.value.trim() && !place.value, key: !!key.value.trim() && !whole.value }))

/** The pieces of text to fill in, with what they said at first. */
let pieces: { node: Text; was: string }[] = []
const fill = () => { for (const { node, was } of pieces) node.data = was.replaceAll(ADDRESS, () => place.value || ADDRESS).replaceAll(KEY, () => whole.value || KEY) }
watch([place, whole], fill)

function take() { address.value = sent.value; sent.value = ''; nextTick(() => keyField.value?.focus()) }
function other() { sent.value = ''; nextTick(() => field.value?.focus()) }
function forget() { address.value = ''; key.value = ''; sent.value = '' }
function read() {
  if (!location.hash.startsWith('#address=')) return
  let got = ''
  try { got = origin(decodeURIComponent(location.hash.slice(9))) } catch { /* cut off on its way */ }
  history.replaceState(history.state, '', location.pathname + location.search)
  if (got === place.value) return
  sent.value = got
  // Whoever comes from their dashboard has the key already: on to this box, once the pictures above it have their height.
  void Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => {}) })).then(() => box.value?.scrollIntoView({ block: 'center' }))
}

const page = import.meta.env.SSR ? '' : location.pathname
onMounted(() => {
  for (const pre of document.querySelectorAll('.vp-doc pre')) {
    const walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) { const node = walk.currentNode as Text; if (node.data.includes(ADDRESS) || node.data.includes(KEY)) pieces.push({ node, was: node.data }) }
  }
  if (over) { address.value = over.address; key.value = over.key; over = null; fill() }
  read()
  addEventListener('hashchange', read)
  addEventListener('pagehide', forget) // or the back button would bring the key back
})
onBeforeUnmount(() => { removeEventListener('hashchange', read); removeEventListener('pagehide', forget); if (location.pathname === page) over = { address: address.value, key: key.value }; forget(); pieces = [] })
</script>

<template>
  <div ref="box" class="cb" role="group" aria-label="Your address and key">
    <div v-if="sent" class="cb-sent" role="status">
      <p>Your dashboard sent its address. Is this yours?<strong>{{ sent }}</strong></p>
      <div class="cb-do">
        <button type="button" class="cb-go" @click="take">Use it</button>
        <button type="button" @click="other">Type my own</button>
      </div>
    </div>
    <template v-else>
      <label>Your dashboard’s address
        <input ref="field" v-model="address" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://my-server.example.ts.net" :aria-invalid="wrong.address">
      </label>
      <label>Your key
        <input ref="keyField" v-model="key" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="sd_…" :aria-invalid="wrong.key">
      </label>
      <p class="cb-said" role="status">{{ said }}</p>
    </template>
  </div>
</template>

<style scoped>
.cb { display: grid; gap: 14px; margin: 20px 0 28px; padding: 20px; border: 1px solid var(--line-strong); border-radius: 14px; background: var(--raised); }
.cb p { margin: 0; line-height: 1.6; }
.cb label { display: grid; gap: 6px; font-size: 13px; color: var(--text-soft); }
.cb input { width: 100%; height: 40px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--page); color: var(--text); font: 400 14px var(--vp-font-family-mono); }
.cb input:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
.cb input::placeholder { color: var(--text-dim); }
.cb-said { font-size: 13px; color: var(--text-soft); }
.cb-sent { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
.cb-sent strong { display: block; font: 500 14px/1.8 var(--vp-font-family-mono); overflow-wrap: anywhere; }
.cb-do { display: flex; gap: 10px; }
.cb button { height: 40px; padding: 0 16px; border: 1px solid var(--line-strong); border-radius: 10px; font-size: 14px; font-weight: 500; color: var(--text); }
.cb button:hover { border-color: var(--text-dim); }
.cb .cb-go { border-color: var(--accent); background: var(--accent); color: var(--ink); }
</style>

<style>
/* All of what is copied can be seen. */
.vp-doc:has(.cb) pre code { white-space: pre-wrap; overflow-wrap: anywhere; width: auto; }
</style>
