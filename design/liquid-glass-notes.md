# Liquid glass reference notes

Source: https://liquidglassdesign.com/ (fetched 2026-11-01, ~17 page fetches).

## Read this first: what the site does and does not give you

The gallery is a curated set of Dribbble/Behance/Pinterest images and videos. Each entry page has a cover image, a short author blurb, and an auto-generated **AI image prompt**. It has **no CSS, no values, no code** for the designs. So the "technique" column below is what I could read from the covers (I viewed four of them) plus the one-paragraph blurbs. It is observation, not extracted source.

The only real code and numbers on the site are in the **Resources** section, which links out to GitHub projects. Those are quoted where they appear. Every CSS value in the synthesis sections is my own suggestion, not something the site states. Treat them as starting points to tune on the real monitor.

The site's own framing is useful and I agree with it:

- Glassmorphism = static recipe: blur, hairline border, soft shadow. This is what the dashboard has today.
- Liquid Glass = refracts (bends) what is behind it, has specular highlights, adapts tint, merges shapes. In a browser that needs SVG `feDisplacementMap` or WebGL, not `backdrop-filter`.
- "Most of what gets posted online as liquid glass on the web is glassmorphism with better lighting."
- Apple shipped opacity controls in iOS 26.1 because legibility complaints were loud. Glass is for the floating layer (toolbars, tab bars, sheets, controls), not body copy. Glass on one or two layers only; "glass on glass on glass reads as a demo."

## Entries

"Seen" = I looked at the cover image. Everything else is from the page text only.

| Name | Link | What it is / technique | Worth stealing? |
|---|---|---|---|
| Liquid Glass Tab Bar UI (Shamnad) | https://liquidglassdesign.com/gallery/liquid-glass-tab-bar-ui | Seen. Dark pill input bar ("Ask AI", icon buttons, detached circular close button) over a heavily distorted dark-grey halftone/ribbed backdrop. Near-black tint, thin bright hairline edge brighter at the top-left, soft light pooling in the middle. Prompt says "frosted and glossy, monochrome black and gray." | Yes. Best dark-mode edge treatment of the set: a 1px border that is brighter on one corner, not uniform. Detached circular secondary button = the "two glass shapes beside each other" pattern. |
| Minimal Dark UI, Mindfulness App (Moiz) | https://liquidglassdesign.com/gallery/minimal-dark-ui-concept-for-a-mindfulness-app-glassmorphism-design | Seen. Dark slate rock photo, very low-opacity grey pills (slider rows with tick dots, a chip, a 3-button media cluster). One white solid circle as the single high-contrast element. Prompt: "monochromatic with subtle highlights, cinematic lighting." | Yes. Shows restraint: glass is nearly invisible fill plus rim light, with exactly one solid accent. The media cluster shows adjacent glass shapes merging at their edges. |
| Payrix SaaS, Web Finance Dashboard (RonDesignLab) | https://liquidglassdesign.com/gallery/payrix-saas-web-finance-dashboard | Seen. Web dashboard on a saturated teal/orange 3D-ribbon backdrop. Light-mode glass: bright white-ish frosted cards, a translucent "Account Value" card with a clear bevelled edge, pill segmented control (Day/Week/Month) with a solid white active pill. Prompt: "frosted panels and glossy accents, vibrant blue and orange." | Partly. Layout and the segmented pill are relevant; the light-fill cards are the opposite of the current dark look. Useful for a light theme. Backdrop is a rendered 3D shape, not CSS gradients. |
| Liquid Glass component, Dynamo Caffeina (Alessandro Gori) | https://liquidglassdesign.com/gallery/liquid-glass-component-dynamo-caffeina | Seen. Rounded glass slab in raw WebGL2. Per-channel refraction: "each colour of light bends by a slightly different amount," so the rainbow split shows only where the shape curves and the flat centre stays clear. Slab resizes to its content and swaps content only when edge-on mid-tumble. Motion can be paused; headline is real DOM text. | Concept only. Chromatic fringe confined to curved edges is the idea to copy (as a faint 1px coloured rim). The accessibility stance (pause motion, real text, glass labelled as decoration) is worth adopting as a rule. |
| Liquid Glass Effect Sidebar UI (Tanvir Ahammed Tamim) | https://liquidglassdesign.com/gallery/liquid-glass-effect-sidebar-ui | Page text only. Frosted sidebar panels, soft lighting, green/earthy palette. Blurb: "soft motion with elegant transparency," "calm, clean navigation." | Low. Confirms the sidebar-as-floating-glass pattern; nothing concrete. |
| Provit, AI Nutrition Tracker Dashboard (Dipa Product) | https://liquidglassdesign.com/gallery/provit-ai-nutrition-tracker-dashboard | Page text only. Pastel blue/purple frosted cards, card layout for data, "minimalistic composition with depth." Prompt explicitly negative-lists "dark color schemes." | Low for dark mode. Useful as the pastel/light theme reference. |
| Liquid Glass Buttons, Hover Effect (Ho3ein) | https://liquidglassdesign.com/gallery/liquid-glass-buttons-hover-effect | Page text only. Frosted rounded buttons with a "smooth hover transition." Blurb: micro-interactions, "the tiniest motion or reflection can shift an interface from functional to emotional." No timing given. | Idea only. Hover = tiny reflection shift, not a size change. |
| Liquid Glass UI, A Soft Motion Experiment (Hatam Alijanpour) | https://liquidglassdesign.com/gallery/liquid-glass-ui-a-soft-motion-experiment | Page text only. Pastel frosted rounded buttons, "layered depth with a sense of motion." No values. | No. Nothing extractable. |
| html-in-canvas (@rpavlini) | https://liquidglassdesign.com/gallery/html-in-canvas | Page text only. Web interface with frosted elements rendered via the experimental HTML-in-canvas path; links to inspora.design. | Watch, don't use. Experimental, would let a shader sample real DOM. Not stable. |
| Liquid Glass SVG filters | https://liquidglassdesign.com/resources/liquid-glass-svg-filters | Resource. Links github.com/shuding/liquid-glass and svg-shaders. Technique: SVG `feDisplacementMap` driven by a generated gradient/displacement image so the backdrop bends at the edges. No code on the site page. | Yes, as an opt-in layer for small controls only (see 1.7). Chromium only for `backdrop-filter: url(#filter)`. |
| Liquid Glass React | https://liquidglassdesign.com/resources/liquid-glass-react | Resource. npm `liquid-glass-react`. Quoted button props: `displacementScale={64} blurAmount={0.1} saturation={130} aberrationIntensity={2} elasticity={0.35} cornerRadius={100} padding="8px 16px"`. Site warns "Safari and Firefox only partially support the effect (displacement will not be visible)." | Values worth reading as a baseline: saturation 130, tiny blur, aberration 2. Library itself: probably not (extra dependency, Chromium-only effect). |
| Liquid Glass Studio | https://liquidglassdesign.com/resources/liquid-glass-studio | Resource. WebGL2 + shaders. Features list: refraction, dispersion, Fresnel reflection, superellipse shapes, blob merging, angled glare, Gaussian blur masking, spring-based shape animation. SDF shapes with smooth-merge. Demo: liquid-glass-studio.vercel.app. | Study only. Gives the vocabulary (superellipse corners, Fresnel, glare angle) to approximate in CSS. Too heavy to ship in a dashboard. |
| vault-liquid-ui (arlan) | https://liquidglassdesign.com/resources/vault-liquid-ui | Resource with full source (React/TS, canvas). Two cards fuse with a concave fillet using a signed-distance-field union with a **smooth minimum**, blend factor `k` default 12 ("one knob from crisp joints to gooey blobs"). Marching squares for the outline. | Concept only. Interesting for a "cards merge when docked" effect in a playful theme. Not for the main one. |
| Real liquid glass for the web (Sam Asante) | https://liquidglassdesign.com/resources/real-liquid-glass-for-the-web | Resource. Headless React lens that refracts the live DOM, text stays selectable, renders in Chrome, Safari, Firefox, zero deps. Demo: glass.samasante.com. | Maybe, later. Only listed option claiming cross-browser. Not evaluated beyond the site blurb; check performance on the target machine before trusting it. |
| What is Liquid Glass? (guide) | https://liquidglassdesign.com/what-is-liquid-glass | Essay. Glassmorphism vs liquid glass, four web approaches ranked by fidelity (CSS only, SVG filters, WebGL, components), design rules above. | Read once. Source of the "what to avoid" list. |

Not fetched (no code expected, covers only): the other ~170 gallery entries. Gallery scrape returned about 30 links; entry pages list more via "Shuffle."

## Synthesis

### (a) Tweaks to the existing glass

Current: `background: rgba(255,255,255,.06)`, `border: 1px solid rgba(255,255,255,.13)`, radius 2rem, `backdrop-filter: blur(24px) saturate(1.2)`, soft shadow.

| # | Tweak | Suggested CSS | Why / source |
|---|---|---|---|
| 1 | Directional rim light instead of a uniform border | Keep the `border` at lower alpha (`rgba(255,255,255,.08)`). Add a `::before` with `inset:0; padding:1px; border-radius:inherit; background: linear-gradient(135deg, rgba(255,255,255,.35), rgba(255,255,255,.04) 40%, rgba(255,255,255,.02) 60%, rgba(255,255,255,.18)); -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; pointer-events:none` | Seen in the tab bar and mindfulness covers: edge brightest at one corner, fading around. Gradient border via mask is plain CSS and works in all browsers. |
| 2 | Inner top highlight and inner bottom shade | Add to `box-shadow`: `inset 0 1px 0 rgba(255,255,255,.14), inset 0 -1px 0 rgba(0,0,0,.25)` alongside the existing drop shadow | Gives the thickness cue glassmorphism lacks. Cheap. |
| 3 | Raise saturation, lower tint | `backdrop-filter: blur(20px) saturate(1.5) brightness(1.05)`; background `rgba(255,255,255,.04)` | Liquid Glass React uses saturation 130 with almost no blur; the glow colours behind the pane should come through. Keep blur at 16 to 24px. Re-check text contrast after lowering tint. |
| 4 | Top-down sheen gradient over the flat tint | `background: linear-gradient(180deg, rgba(255,255,255,.09), rgba(255,255,255,.03) 45%), rgba(255,255,255,.03)` (or two background layers) | Flat 6% fill looks dead next to the references; a slight vertical gradient reads as a curved surface. |
| 5 | Film grain over glass and backdrop | Static SVG `feTurbulence` as a data-URI `background-image` on the backdrop wrapper, `opacity:.04` to `.06`, `mix-blend-mode: overlay` | Directly counters gradient banding on the large radial glows (see d). Prefer putting it on the backdrop, not on every pane. |
| 6 | Responsive highlight tied to pointer | One CSS var pair `--mx/--my` set on `pointermove` (rAF-throttled) on the pane; `radial-gradient(400px circle at var(--mx) var(--my), rgba(255,255,255,.08), transparent 60%)` as an extra background layer. Only on the focused/hovered pane. | Cheap stand-in for the "specular highlight that shifts" Apple describes. Skip on touch. |
| 7 | Optional real refraction for small controls only | SVG filter with `feImage` (gradient displacement map) + `feDisplacementMap scale≈20-40`, applied as `backdrop-filter: blur(2px) url(#glass) saturate(1.4)` on the segmented control or a floating bar. Gate with `@supports` and a Chromium check, fall back to tweak 3. | This is the shuding/svg-shaders approach the site links to. Chromium only; Firefox and Safari ignore the url() part. Small surfaces keep the cost down. |
| 8 | Superellipse feel on big radii | Don't change 2rem on panes. For pills, use `border-radius: 999px`. If a "squircle" is wanted, `corner-shape: squircle` is Chromium-only and recent: verify before use. | Studio uses superellipse shapes. Low priority. |

Chromium caveats that matter here:

- `backdrop-filter` is not applied, or looks wrong, when an ancestor has `transform`, `filter`, `opacity < 1`, `will-change: transform`, or `mask`, because the ancestor creates a new backdrop root and the pane then blurs only that ancestor's content. Motion's `layout` / `layoutId` animations apply transforms to the animated element and sometimes parents. Keep glass panes as **leaf-ish elements**, animate a wrapper's opacity/transform only if the pane sits outside that wrapper, or put the blur on a sibling layer behind the content.
- Nested `backdrop-filter` (glass inside glass) blurs the parent glass's result, not the page. It also multiplies cost. Avoid; use a plain translucent fill for inner elements.
- SVG filters inside `backdrop-filter` are Chromium only (Liquid Glass React's own note). Don't make the layout depend on it.
- `mask-composite: exclude` for gradient borders is supported in current Chromium, Firefox and Safari (`-webkit-` prefixed form needed for older Safari). Fine here.

### (b) Motion patterns

The site gives almost no timing numbers (only `elasticity={0.35}` in the React lib and "spring-based shape animation" in Studio). These are my suggestions, to compare against the current 420/38 pill.

| Pattern | Where seen | Suggestion for Motion |
|---|---|---|
| Sliding pill with slight overshoot | Payrix segmented control; Studio springs | Current `stiffness 420, damping 38` is critically damped to slightly over (ratio ≈ 0.93 with mass 1). It's crisp, no wobble. Try `stiffness 380, damping 30` for a hint of settle, or `mass 0.8` variants. Don't go below damping 26 on a dashboard. |
| Pill stretches in the travel direction | Studio blob merging; "liquid" feel | Animate `scaleX` of the pill to ~1.06 while the layout transition is in flight, return on settle. In Motion: `whileTap`/animate on a child, or derive from `useVelocity` of x. Keep it under 8%. |
| Press = glass compresses | liquid-glass-react "elasticity" | `whileTap={{ scale: 0.97 }}` with `type:"spring", stiffness:500, damping:30`. Release springs back. |
| Hover = reflection shifts, not size | Ho3ein hover buttons | Animate the sheen gradient position / rim-light opacity (`.35` to `.5`) over `150ms` ease-out. No layout shift. |
| Pane enter | Dynamo Caffeina (content swapped while hidden) | Fade + 8px rise, `duration .28`, `ease [0.22, 1, 0.36, 1]`. Stagger children `.03` to `.05` s, cap at ~8 children. |
| Shape morph between states | Studio / Apple container | Use `layout` on one shared glass element and swap its content, rather than unmounting panes. Needs the transform caveat above; test that blur survives. |
| Reduce motion | Dynamo Caffeina accessibility stance | Wrap with Motion's `useReducedMotion()`; replace springs with `duration: 0` or a 120ms fade. Also pause any ambient glow drift. |

### (c) Directions for alternative themes

These are whole design systems (surface, edge, type, density, motion), not palettes.

1. **Obsidian (dark, restrained).** From the mindfulness and tab-bar covers. Near-black backdrop with one or two dim colour glows, panes are almost-clear fills with directional rim light and no visible shadow. Exactly one solid-white accent element per view (the active pill, the primary button). Type: light-weight grotesque, tabular numerals, large type for key numbers, tiny grey labels. Motion: slow, damped springs (damping ≥ 34), no overshoot. Density: roomy. This is the closest to the current look, tightened.
2. **Prism (full liquid glass, showpiece).** From Dynamo Caffeina and the SVG-filter resources. Refraction on small floating controls (nav bar, segmented control, command bar) via SVG displacement, faint chromatic fringe at edges, pointer-tracked specular, content panes stay near-solid for legibility. Motion: springy with slight stretch on the pill. Chromium-only wow, falls back to Obsidian rules elsewhere. Highest cost and highest risk; ship as opt-in.
3. **Daylight (light frosted).** From Payrix and Provit. Bright pastel or photographic backdrop, white 55 to 70% fills, soft coloured shadows, dark text, solid white active pill. Needs its own contrast table; blur can drop to 12 to 16px because the fills are denser. Good for daytime use and for a projector/laptop on battery.
4. **Slab (flat-solid with glass only on overlays).** Reaction to the "glass on glass is a demo" warning. Opaque dark cards (`#14161a` family) with hairline borders and zero blur; glass reserved for the floating layer only (nav bar, modals, tooltips). Tight density, mono numerals. Cheapest to render and best on contrast; the safe default if the glass themes disappoint on the 27-inch monitor.
5. **Blob (playful, optional).** From vault-liquid-ui: cards that fuse with a concave fillet when docked together, smooth-min blend. Canvas/SVG path work, not CSS. Probably a toy; listed so it isn't re-researched.

### (d) What to avoid

| Risk | Detail | Mitigation |
|---|---|---|
| Text contrast on glass | Site's own main warning; Apple had to add opacity controls. Light text on a 4 to 6% white fill over a bright glow can drop below 4.5:1. | Check against the **brightest** point of the backdrop, not the average. Keep a `--glass-fill` token so the fill can be raised per theme. Honour `prefers-reduced-transparency` (Chromium support is recent) and `prefers-contrast: more` by switching to opaque fills. |
| Glass on glass | Nested blur is costly and muddy. | One glass layer per region. Inner items use plain tints. |
| Large backdrop-filter areas | Blur cost scales with pixel area; a 2560x1440 screen with several big panes plus animated glows can drop frames, especially during Motion layout animations that force re-blur each frame. | Cap blur at ~24px, limit panes that blur to the main ~4 to 6, avoid animating the blurred element's size (animate content inside), use `will-change` sparingly. Profile in Chrome DevTools Performance with paint flashing on. |
| Gradient banding | Large dark radial glows on an 8-bit low-DPI panel show visible steps. Worse on dark, low-contrast gradients. | Add 3 to 5% grain on the backdrop (tweak 5), or dither via an SVG noise overlay. Avoid very long, very low-contrast gradients; add intermediate stops. Don't judge banding from a screenshot. |
| Low-DPI hairlines | 1px borders at 13% alpha and 1px inner highlights can vanish or shimmer on a ~109 ppi 27-inch 1440p panel; rim gradients with sub-pixel fades alias. | Make rim highlights 1px at higher peak alpha (`.25` to `.35`) over a short arc rather than a faint full ring. Test at 100% zoom on the real monitor. |
| Chromatic aberration / displacement on text | Distorts straight lines and small type. | Only on controls with short labels or icons, never behind body copy or tables. |
| Backdrop-root breakage | A transform/filter/opacity ancestor silently turns blur off. | Add a dev check or a visual test page; keep a solid-fill fallback so the pane is still legible if blur is dropped. |
| Always-on ambient motion | Drifting glows keep the GPU busy and the page animating at idle. | Pause when the tab is hidden (`visibilitychange`) and under reduced motion. |
| Copying Apple's "clear" mode wholesale | Site notes the early backlash. | Default to the tinted/denser variant; make clearer glass a theme option. |

## Suggested order if acting on this

1. Tweaks 1, 2, 4 (pure CSS, low risk), then judge on the real monitor.
2. Tweak 5 (grain) if banding is visible.
3. Motion: try `380/30` against `420/38` side by side; add press and reduced-motion handling.
4. Only then consider Prism (tweak 7) as an opt-in theme.

## Unverified

- No CSS from any gallery entry was available, so none of the entry "techniques" are confirmed implementation details.
- I did not read the shuding/liquid-glass source, the liquid-glass-react prop table beyond the quoted example, or run any demo. Chromium behaviour statements (backdrop root, SVG-in-backdrop-filter, `corner-shape`, `prefers-reduced-transparency`) are from general knowledge and the site's own notes; confirm in the target Chrome version before relying on them.
- Suggested spring and CSS values are untested.
