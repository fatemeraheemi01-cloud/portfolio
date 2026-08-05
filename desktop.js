/* ============================================================
   Farra OS — desktop runtime
   Window manager, dock magnification, boot, clock, context menu,
   wallpaper, and the app content registry. Vanilla JS, no build.
   ============================================================ */
(function () {
  "use strict";

  /* ---------- persistence helpers (only keys we own) ---------- */
  const LS = {
    get(k, d) { try { const v = localStorage.getItem("farraos:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("farraos:" + k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- shared sketch wall backend (optional) ----------
     Fill these in to make the Sketch wall shared across ALL visitors.
     1. Create a free project at supabase.com
     2. SQL editor → run:
          create table sketches (
            id uuid primary key default gen_random_uuid(),
            img text not null,
            created_at timestamptz default now()
          );
          alter table sketches enable row level security;
          create policy "public read"   on sketches for select using (true);
          create policy "public insert" on sketches for insert with check (true);
     3. Settings → API → paste the Project URL and the anon public key below.
     Leave blank and the wall stays local to each visitor's browser.        */
  const SUPABASE = { url: "", key: "", table: "sketches" };
  const cloudOn = () => !!(SUPABASE.url && SUPABASE.key);
  const cloudHeaders = () => ({ apikey: SUPABASE.key, Authorization: "Bearer " + SUPABASE.key, "Content-Type": "application/json" });
  async function cloudList() {
    const r = await fetch(`${SUPABASE.url}/rest/v1/${SUPABASE.table}?select=id,img,created_at&order=created_at.desc&limit=24`, { headers: cloudHeaders() });
    if (!r.ok) throw new Error("list failed");
    return (await r.json()).map(x => ({ id: x.id, u: x.img, ts: Date.parse(x.created_at) || Date.now() }));
  }
  // Upsert by a stable client-generated uuid, so re-editing the same sketch
  // updates its record instead of adding a duplicate.
  async function cloudSave(recId, dataURL) {
    const r = await fetch(`${SUPABASE.url}/rest/v1/${SUPABASE.table}?on_conflict=id`, {
      method: "POST",
      headers: Object.assign(cloudHeaders(), { Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({ id: recId, img: dataURL })
    });
    if (!r.ok) throw new Error("save failed");
  }
  async function cloudDelete(recId) {
    await fetch(`${SUPABASE.url}/rest/v1/${SUPABASE.table}?id=eq.${recId}`, { method: "DELETE", headers: cloudHeaders() }).catch(() => {});
  }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  const svg = (p, w, h) => `<svg width="${w||16}" height="${h||16}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const ICON = {
    folder: svg('<path d="M1.5 4.5a1 1 0 0 1 1-1h3l1.2 1.4H13.5a1 1 0 0 1 1 1v6.1a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/>'),
    doc: svg('<path d="M4 1.5h5l3 3v10a.5.5 0 0 1-.5.5h-7.5a.5.5 0 0 1-.5-.5v-12a.5.5 0 0 1 .5-.5z"/><path d="M9 1.5v3h3"/>'),
    grid: svg('<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>'),
    person: svg('<circle cx="8" cy="5.5" r="2.7"/><path d="M2.8 13.5a5.2 5.2 0 0 1 10.4 0"/>'),
    star: svg('<path d="M8 1.6l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.4l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/>'),
    mail: svg('<rect x="1.5" y="3.5" width="13" height="9" rx="1.4"/><path d="M2 4.5l6 4 6-4"/>'),
    chevL: svg('<path d="M10 3.5L5.5 8l4.5 4.5"/>'),
    gear: svg('<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"/>'),
    home: svg('<path d="M2.5 7.5L8 3l5.5 4.5"/><path d="M4 7v6.5h8V7"/>'),
    link: svg('<path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1"/>')
  };

  /* ================= CONTENT ================= *
   * Edit these arrays/objects to change what visitors read. Project
   * images are <image-slot> drop targets — drag your own images in.  */
  const PROJECTS = [
    { id: "p0", title: "Marco", subtitle: "Brand identity redesign for a digital marketing agency", tags: ["Brand Identity", "Logo Design", "Print"],
      role: "Brand Designer", year: "2025", team: "Identity · Print · Digital", platform: "Print & Digital",
      cover: "assets/marco/cards.jpg",
      hero: "assets/marco/cards.jpg",
      lede: "A complete visual identity redesign focused on creating a clear, scalable, and cohesive brand system across physical and digital touchpoints.",
      sections: [
        { h: "Project overview", p: "Marco is a digital marketing agency working with clients across print and digital channels. Its materials had been produced one at a time, without a shared visual language, so nothing read as part of the same company. The objective was to rebuild the identity from the logotype outward and define a system — mark, colour, type, layout — that any future piece could be built from. The work moved from audit to core identity to applications." },
        { h: "The challenge", p: "There was no consistent visual language. Logo versions differed between files, colour and typography changed from piece to piece, and each new asset was designed in isolation. The result was a set of disconnected materials and an identity that carried no recognition from one touchpoint to the next." },
        { h: "The solution", p: "The redesign introduced a refined logotype, a fixed colour palette, a single typographic system, and a flexible layout framework that scales from a business card to a screen. Each decision was made to remove ambiguity in production: one mark to reach for, one set of colours to specify, one type hierarchy to follow. The system is built so materials Marco has not made yet already have rules to follow." },
        { h: "Identity system", p: "The mark is a stacked chevron — repeated ascending strokes reading as upward movement, drawn on the same geometry as the logotype. It holds at small sizes, works as a standalone icon, and reverses cleanly on dark and on the brand orange." },
        { fig: "marco-logo", src: "assets/marco/logo.jpg", ar: "16/10", pad: true, cap: "Primary logotype and symbol" },
        { sw: [{ n: "Ember", hex: "#C9401A", r: "Primary" }, { n: "Graphite", hex: "#2A2E33", r: "Secondary" }, { n: "Paper", hex: "#FFFFFF", r: "Ground" }, { n: "Ash", hex: "#E6E3E0", r: "Support" }], cap: "Colour palette — two brand colours, two grounds" },
        { type: [{ s: "Aa", n: "Geometric sans — Display", u: "Logotype, headlines, numerals" }, { s: "Aa", n: "Geometric sans — Text", u: "Body copy, contact details, captions" }], cap: "Typography" },
        { h: "Grid and graphic elements", p: "A four-column grid governs print formats, with the logotype anchored top-left and contact information set to a fixed baseline. The chevron doubles as a graphic device: enlarged and cropped it becomes a full-bleed pattern for covers and envelopes, at small scale it marks corners and dividers." },
        { h: "Business card", p: "Duplex stock in graphite and ember. The front carries the logotype at full width; the reverse holds the name, role and contact block on a strict left margin." },
        { fig: "marco-card", src: "assets/marco/cards.jpg", ar: "4/3" },
        { h: "Letterhead", p: "A4 letterhead with the mark set top-right and contact details ruled at the foot, leaving the body of the page open for correspondence." },
        { fig: "marco-letterhead", src: "assets/marco/stationery.jpg", ar: "4/3", cap: "Letterhead and compliment slip" },
        { h: "Folder", p: "Presentation folder in graphite with the chevron blind-embossed on the cover. Interior faces stay plain so inserted documents lead." },
        { fig: "marco-folder", ar: "4/3", ph: "Drop the folder mockup" },
        { h: "Envelope", p: "DL envelope using the cropped chevron pattern as a full-bleed field, with the return address reversed out in white." },
        { fig: "marco-envelope", ar: "4/3", ph: "Drop the envelope mockup" },
        { h: "Coffee cup", p: "Takeaway cup for the studio and client meetings — symbol only, no logotype, testing the mark on its own." },
        { h: "Gift bag", p: "Ember bag with the logotype centred at optical middle and the chevron repeated along the gusset." },
        { h: "Mouse pad", p: "Desk item in graphite with the symbol placed at the lower-right corner, sized to stay quiet in daily use." },
        { h: "App icon", p: "The symbol reduced to its three innermost strokes for legibility on a small tile, ember on graphite." },
        { h: "The system together", p: "Seen as a set, the pieces share one mark, one palette and one grid — the point of the redesign." }
      ] },
    { id: "p1", title: "Maya Studios", subtitle: "Designing a scalable multi-brand digital ecosystem", tags: ["Design System", "Web Design", "Visual Identity"],
      role: "Lead Designer", year: "Concept Project", team: "Brand Strategy · UI · Motion", platform: "Web",
      cover: "assets/maya-build.png",
      hero: "assets/maya-growth.png",
      lede: "Maya Studios is a conceptual design system created to unify three independent digital products under one recognisable ecosystem.",
      sections: [
        { h: "Overview", p: "The challenge wasn't simply designing three websites — it was creating a shared design language that lets every product express its own personality while still feeling like part of the same family. The result is a flexible visual system where consistency and individuality coexist." },
        { h: "The challenge", p: "Multi-brand companies usually fail in one of two ways: every product looks identical, so its unique purpose never lands — or every product looks completely different, so the ecosystem loses recognition. Maya Studios had to solve that balance: three distinct experiences that immediately feel related without becoming repetitive." },
        { h: "The solution", p: "Instead of treating each website as an isolated project, I designed a modular system that scales across brands. Each product keeps its own visual personality, colour palette, imagery, layouts and interaction patterns — while sharing typography, grid, spacing, components, motion principles, iconography, accessibility standards and UX philosophy." },
        { fig: "p1-b", src: "assets/maya-build.png" },
        { h: "Maya Build", p: "Architecture, construction and engineering — a visual language built around precision, structure and confidence." },
        { fig: "p1-c", src: "assets/maya-growth.png" },
        { h: "Maya Growth", p: "Marketing, analytics and business growth — energetic yet clean visual communication." },
        { fig: "p1-d", src: "assets/maya-ai.png" },
        { h: "Maya AI", p: "Artificial intelligence and emerging technology — a more futuristic identity that stays connected to the ecosystem." },
        { h: "Design principles", p: "Clarity over complexity. Systems before screens. Consistency without repetition. Scalable components. Human-centred experiences. Performance-first thinking." },
        { h: "Design system", p: "A shared foundation across all three products: typography, responsive grids, design tokens, reusable UI components, spacing rules, motion principles, accessibility guidelines and a scalable visual language. Each product extends the system instead of replacing it." },
        { h: "Outcome", p: "Aligning navigation patterns, page framework, core components and selected motion behaviours created a subtle sense of familiarity — not identical products, but consistent cues that let users instinctively recognise the same brand family. The result is a scalable ecosystem that supports future growth, strengthens recognition and delivers a more cohesive experience across every product." }
      ] }
  ];
  void 0;

  const NOTES = [
    { t: "Make your mark.", d: "No pressure. Just leave something that says, \"I was here.\"" },
    { t: "Design philosophy", d: "Design is not the final layer of a product—it's part of how the product thinks." },
    { t: "Problems, not decoration", d: "Design is a tool for solving problems, not decorating them. Every project starts with people, business goals, and the challenge behind them." },
    { t: "Complexity into clarity", d: "Thoughtful visual systems help brands communicate better, products become easier to use, and ideas become memorable." },
    { t: "What I look for", d: "Work that simplifies complexity, strengthens communication, and helps businesses move forward through thoughtful design decisions." },
    { t: "AI doesn't replace creativity, it creates more room for it.", d: "I use AI to reduce time spent on repetitive work and accelerate exploration, allowing me to focus on strategy, refinement, and the decisions that shape meaningful design. At the end of the day, tools can generate options, but it is the designer's perspective that gives them purpose." }
  ];

  const RESUME = [
    { when: "2025 — Now", role: "Freelance Senior Designer", org: "Remote", p: "Branding, websites and digital experiences for local and international clients — identity systems, UI, landing pages, motion and creative direction." },
    { when: "2024 — 2025", role: "Graphic & Motion Designer", org: "Admentor Digital Marketing Agency", p: "Campaign visuals, motion graphics and advertising creatives across multiple brands, working alongside marketing strategists." },
    { when: "2023 — 2024", role: "Graphic & Motion Designer", org: "Paravash Digital Marketing Agency", p: "Social media campaigns and digital advertising — visual content, motion graphics and marketing creatives." },
    { when: "2022 — 2023", role: "Graphic & UI Designer", org: "Meydan Azadi Art Magazine", p: "Led the publication's visual language across print, web and social — editorial design, posters, cultural campaigns and UI." },
    { when: "2019 — 2022", role: "Print Graphic Designer", org: "Printing House", p: "Packaging, brochures, catalogs and prepress. Built a foundation in typography, layout systems, colour management and production." },
    { when: "2019 — 2022", role: "BA, Digital Arts — Motion Graphics", org: "IRIB University", p: "Bachelor's degree in digital arts with a focus on motion graphics." }
  ];

  const EXPERTISE = ["Brand Identity", "Logo Design", "Visual Identity Systems", "Creative & Art Direction", "Editorial Design", "Campaign & Marketing Design", "Web & UI Design", "Landing Pages", "Motion Graphics", "Design Systems", "Typography", "Visual Communication"];
  const SOFTWARE = ["Figma", "Illustrator", "Photoshop", "After Effects", "InDesign", "Premiere Pro", "Blender", "Cinema 4D", "Framer", "Claude AI", "ChatGPT", "Midjourney"];

  const NDA_MAILTO = "mailto:farafaradrahimi@gmail.com?subject=" + encodeURIComponent("Request for Private Portfolio") + "&body=" + encodeURIComponent("Hello,\n\nI'm interested in your branding and website design services and would like to request access to your private NDA portfolio.\n\nName:\nCompany:\nProject:\nTimeline:\n\nThank you.");

  const CONTACTS = [
    { k: "Email", v: "farafaradrahimi@gmail.com", href: "mailto:farafaradrahimi@gmail.com", color: "#0a84ff" },
    { k: "Phone", v: "Add link", href: "tel:+989050776190", color: "#30d158" },
    { k: "Location", v: "Tehran, Iran", href: "#", color: "#ff9f0a" },
    { k: "LinkedIn", v: "Add link", href: "#", color: "#0a66c2" },
    { k: "Behance", v: "Add link", href: "#", color: "#1769ff" },
    { k: "Instagram", v: "Add link", href: "#", color: "#c13584" }
  ];

  const WALLPAPERS = [
    { id: "dunes", url: "assets/wallpaper-dunes.jpg" },
    { id: "fog", url: "assets/wallpaper-fog.jpg" },
    { id: "light", url: "assets/wallpaper-light.png" },
    { id: "dark", url: "assets/wallpaper-dark.png" }
  ];

  /* ================= APP REGISTRY =================
   * Each app: id, title, icon (png for dock), and a render() returning HTML.
   * Some use a sidebar (Finder-style). openApp() reads these.            */
  const APPS = {
    projects: {
      title: "Projects", dockIcon: "assets/icons/finder.png", w: 860, h: 580, sidebar: true,
      render: () => finderShell("Projects", PROJECTS.length + " items", projectGrid()),
      menu: "Finder"
    },
    about: {
      title: "About Me", dockIcon: null, glyph: ICON.person, color: "var(--accents-indigo)", w: 640, h: 560, sidebar: false,
      render: () => contentShell("About Me", aboutPage()), menu: "About"
    },
    resume: {
      title: "Résumé", dockIcon: null, glyph: ICON.star, color: "var(--accents-orange)", w: 620, h: 580, sidebar: false,
      render: () => contentShell("Résumé", resumePage()), menu: "Preview"
    },
    contact: {
      title: "Contact", dockIcon: "assets/icons/mail.png", w: 560, h: 560, sidebar: false,
      render: () => contentShell("Contact", contactPage()), menu: "Contacts"
    },
    notes: {
      title: "Notes", dockIcon: "assets/icons/notes.png", w: 760, h: 520, sidebar: false,
      render: () => notesApp(), menu: "Notes"
    },
    settings: {
      title: "Wallpaper", dockIcon: "assets/icons/settings.png", w: 560, h: 460, sidebar: false,
      render: () => contentShell("Wallpaper", settingsPage()), menu: "System Settings"
    },
    photos: {
      title: "Gallery", dockIcon: "assets/icons/photos.png", w: 820, h: 560, sidebar: false,
      render: () => contentShell("Gallery", galleryPage()), menu: "Photos"
    }
  };

  /* ---------- content renderers ---------- */
  function slot(id, ph, extra, fit) { return `<image-slot id="${id}" shape="rect" fit="${fit||'cover'}" placeholder="${ph||'Drop an image'}" style="width:100%;height:100%;display:block" ${extra||''}></image-slot>`; }
  function src(u) { return u ? `src="${u}"` : ''; }

  function finderShell(title, count, inner) {
    return `
    <div class="win-body">
      <div class="sidebar">
        <div style="height:44px"></div>
        <div class="side-section">Favourites</div>
        <div class="side-item active" data-nav="projects">${gi(ICON.grid)}<span>Projects</span></div>
        <div class="side-item" data-open="about">${gi(ICON.person)}<span>About Me</span></div>
        <div class="side-item" data-open="notes">${gi(ICON.doc)}<span>Notes</span></div>
        <div class="side-item" data-open="photos">${gi(ICON.grid)}<span>Gallery</span></div>
        <div class="side-item" data-open="resume">${gi(ICON.star)}<span>Résumé</span></div>
        <div class="side-item" data-open="contact">${gi(ICON.mail)}<span>Contact</span></div>
      </div>
      <div class="win-content">
        <div class="finder-toolbar">
          <button class="tb-btn" data-back style="visibility:hidden">${ICON.chevL}</button>
          <span class="path" data-title>${title}</span><span class="count" data-count>${count}</span>
        </div>
        <div class="win-scroll" data-scroll>${inner}</div>
      </div>
    </div>`;
  }
  function gi(inner) { return `<span class="gi">${inner}</span>`; }

  function contentShell(title, inner) {
    return `
    <div class="win-content" style="flex:1">
      <div class="win-scroll" data-scroll>${inner}</div>
    </div>`;
  }

  function projectGrid() {
    return `<div class="proj-grid">` + PROJECTS.map(p => `
      <div class="proj-card" data-proj="${p.id}">
        <div class="proj-thumb">${slot(p.id + "-t", "Drop project cover", src(p.cover))}</div>
        <div class="proj-meta">
          <div class="t">${p.title}</div>
          <div class="s">${p.subtitle}</div>
          <div class="proj-tags">${p.tags.map(t => `<span class="tag">${t}</span>`).join("")}</div>
        </div>
      </div>`).join("") + ndaCTA() + `</div>`;
  }

  function ndaCTA() {
    return `<div class="proj-card nda-card">
      <div class="nda-badge"><svg width="11" height="13" viewBox="0 0 12 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.2" y="5.8" width="9.6" height="7.2" rx="1.8"/><path d="M3.6 5.8V4a2.4 2.4 0 0 1 4.8 0v1.8"/></svg><span>NDA</span></div>
      <div class="nda-eyebrow">Private Work</div>
      <div class="nda-h">Selected Projects Available Upon Request</div>
      <p class="nda-p">Some of my most comprehensive branding and website design projects are protected by non-disclosure agreements and cannot be displayed publicly.</p>
      <p class="nda-p">If you're considering working together, I'd be happy to share a curated selection of confidential case studies in a private presentation.</p>
      <div class="nda-actions">
        <a class="nda-btn primary" data-nda-request href="${NDA_MAILTO}">Request Private Portfolio</a>
        <button class="nda-btn ghost" data-open="contact">Start a Project</button>
      </div>
    </div>`;
  }

  function caseStudy(p) {
    const cap = s => s.cap ? `<div class="fig-cap">${s.cap}</div>` : "";
    const secs = p.sections.map(s => {
      if (s.fig) return `<div class="fig-wrap"><div class="figure${s.pad ? ' pad' : ''}" style="aspect-ratio:${s.ar || '16/10'}">${slot(s.fig, s.ph || "Drop a project image", src(s.src), s.pad ? "contain" : "cover")}</div>${cap(s)}</div>`;
      if (s.sw) return `<div class="fig-wrap"><div class="swatches">${s.sw.map(c => `<div class="sw"><span class="chip" style="background:${c.hex}"></span><span class="n">${c.n}</span><span class="m">${c.hex}</span><span class="m">${c.r}</span></div>`).join("")}</div>${cap(s)}</div>`;
      if (s.type) return `<div class="fig-wrap"><div class="typespec">${s.type.map(t => `<div class="ts"><span class="g">${t.s}</span><span class="n">${t.n}</span><span class="m">${t.u}</span></div>`).join("")}</div>${cap(s)}</div>`;
      return `<h2>${s.h}</h2><p>${s.p}</p>`;
    }).join("");
    return `<div class="case">
      <div class="case-hero">${slot(p.id + "-hero", "Drop a hero image", src(p.hero))}</div>
      <div class="case-body">
        <div class="case-eyebrow">Case study</div>
        <h1>${p.title}</h1>
        <p class="lede">${p.lede}</p>
        <div class="facts">
          <div class="f"><div class="k">Role</div><div class="v">${p.role}</div></div>
          <div class="f"><div class="k">Year</div><div class="v">${p.year}</div></div>
          <div class="f"><div class="k">Team</div><div class="v">${p.team}</div></div>
          <div class="f"><div class="k">Platform</div><div class="v">${p.platform}</div></div>
        </div>
        ${secs}
      </div>
    </div>`;
  }

  function aboutPage() {
    return `<div class="page">
      <div class="about-head">
        <div class="about-portrait">${slot("portrait", "Drop your portrait", src("assets/farra-portrait.png"))}</div>
        <div><div class="n">Farra Rahimi</div><div class="r">Senior Multidisciplinary Designer — Tehran, Iran</div></div>
      </div>
      <h2>My approach</h2>
      <p>For me, design has never been about decoration. It's about understanding a problem, finding the right solution, and making that solution feel effortless.</p>
      <p>I like asking questions before opening Figma, because the best visual decisions usually come from understanding people, not just pixels.</p>
      <p>Over the last decade, I've worked across branding, web design, motion graphics, editorial design, and digital marketing. That mix of experiences helps me look beyond visuals and think about the bigger picture—how design supports business goals, improves communication, and creates better experiences.</p>
      <p>I enjoy building from scratch, refining ideas, and turning complexity into something simple, clear, and memorable</p>
    </div>`;
  }

  function resumePage() {
    return `<div class="page">
      <h1>Résumé</h1>
      <div class="sub">Brand identity · Web design · Motion graphics · Visual communication</div>
      ${RESUME.map(r => `<div class="res-row"><div class="when">${r.when}</div><div class="what"><div class="role">${r.role}</div><div class="org">${r.org}</div><p>${r.p}</p></div></div>`).join("")}
      <h2>Core expertise</h2>
      <p>${EXPERTISE.join(" · ")}</p>
      <h2>Software</h2>
      <p>${SOFTWARE.join(" · ")}</p>
      <h2>Languages</h2>
      <p>Persian — Native · English — Professional working proficiency</p>
    </div>`;
  }

  function contactPage() {
    return `<div class="page">
      <h1>Say hello</h1>
      <div class="sub">Available for branding, web and motion projects — remote or in Tehran. Email is the fastest way to reach me.</div>
      <div class="contact-list">
        ${CONTACTS.filter(c => c.v !== "Add link").map(c => `<div class="contact-row">
          <span class="ci" style="background:${c.color}">${ICON.link}</span>
          <div class="cx"><div class="k">${c.k}</div><div class="v">${c.v}</div></div>
          <button class="copy-btn" data-copy="${c.v}">Copy</button>
        </div>`).join("")}
      </div>
      <div class="contact-form">
        <div class="k">Message</div>
        <textarea class="contact-msg" data-contact-msg rows="4" placeholder="Tell me about your project…"></textarea>
        <button class="nda-btn primary" data-contact-send>Send Email</button>
      </div>
    </div>`;
  }

  /* ---------- Notes app (typable + drawable, persisted) ---------- */
  function notesData() {
    let d = LS.get("notes7", null);
    if (!d) { d = NOTES.map((n, i) => ({ id: "n" + (i + 1), t: n.t, d: n.d, ink: null, ts: Date.now() - i * 86400000 })); LS.set("notes7", d); }
    return d;
  }
  function saveNotes(d) { LS.set("notes7", d); }
  function fmtDate(ts) { const d = new Date(ts); return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); }

  function notesApp() {
    const notes = notesData();
    return `<div class="notes-app" data-notes>
      <div class="notes-col">
        <div class="notes-col-head"><span class="h">Notes</span>
          <button class="nt-btn" data-note-new title="New note">${svg('<path d="M8 2.8v10.4M2.8 8h10.4"/>')}</button>
        </div>
        <div class="notes-col-list" data-note-list>${notes.map(noteRow).join("")}</div>
      </div>
      <div class="notes-editor" data-note-editor>
        <div class="notes-empty">Select a note, or create one</div>
      </div>
    </div>`;
  }
  function noteRow(n) {
    const plain = (n.d || "").replace(/<[^>]*>/g, "").slice(0, 46);
    return `<div class="note-row" data-note="${n.id}">
      <div class="rt">${n.t || "New Note"}</div>
      <div class="rd">${n.ink ? '<span class="ink-dot">✎ sketch · </span>' : ''}${plain || "No additional text"}</div>
    </div>`;
  }
  function noteEditorHTML(n) {
    return `
      <div class="notes-tools">
        <button class="nt-btn note-back-btn" data-note-back title="Back to list" style="display:none">${ICON.chevL}</button>
        <span class="nt-date">${fmtDate(n.ts)}</span>
        <span class="nt-sp"></span>
        <button class="nt-btn" data-note-draw title="Draw">${svg('<path d="M3 13l.9-3.1L11 2.8a1.3 1.3 0 0 1 1.9 0l.3.3a1.3 1.3 0 0 1 0 1.9L6.1 12.1z"/>')}</button>
        <button class="nt-btn danger" data-note-del title="Delete note">${svg('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.6a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.6"/>')}</button>
      </div>
      <div class="notes-page">
        <div class="note-title" contenteditable="true" data-nt-title>${n.t || ""}</div>
        <div class="note-body" contenteditable="true" data-nt-body>${n.d || ""}</div>
        <div class="draw-invite">🎨 No rules, just doodles — your sketch joins the wall when you're done.</div>
        <div class="sketch-wrap" data-sketch style="${n.ink ? '' : 'display:none'}">
          <div class="sketch-bar">
            <span class="tool-group" role="group" aria-label="Tool">
              <button class="tool on" data-tool="pen" title="Pen">${svg('<path d="M3 13l.9-3.1L11 2.8a1.3 1.3 0 0 1 1.9 0l.3.3a1.3 1.3 0 0 1 0 1.9L6.1 12.1z"/>')}</button>
              <button class="tool" data-tool="calligraphy" title="Calligraphy">${svg('<path d="M3.5 12.5c2-4 5-7.5 9-9.5-1 3.5-3.5 7.5-6.5 9.5z"/><path d="M2.5 14h5"/>')}</button>
              <button class="tool" data-tool="marker" title="Marker">${svg('<path d="M4.5 12.5l-1.6.5.5-1.6 6.4-6.4 1.1 1.1z"/><path d="M9.8 5l1.4-1.4a1.6 1.6 0 0 1 2.2 2.2L12 7.2z"/><path d="M2.5 14.5h11"/>')}</button>
              <button class="tool" data-tool="pencil" title="Pencil">${svg('<path d="M2.8 13.2l1-2.8L10.8 3.4l1.8 1.8-7 7z"/><path d="M10.2 4l1.8 1.8"/>')}</button>
              <button class="tool" data-tool="spray" title="Spray">${svg('<circle cx="5" cy="5" r=".8"/><circle cx="8.5" cy="3.5" r=".8"/><circle cx="11" cy="6" r=".8"/><circle cx="7" cy="7.5" r=".8"/><circle cx="10.5" cy="9.5" r=".8"/><circle cx="5.5" cy="10.8" r=".8"/><circle cx="8.5" cy="12.5" r=".8"/>')}</button>
              <button class="tool" data-tool="glow" title="Neon glow">${svg('<path d="M4 12c2.5-1 3-5.5 8-8"/><path d="M3 14.5c4-1.5 5-7 10-10" opacity=".4"/>')}</button>
              <button class="tool" data-tool="rainbow" title="Rainbow">${svg('<path d="M2.5 12a5.5 5.5 0 0 1 11 0"/><path d="M5 12a3 3 0 0 1 6 0"/>')}</button>
              <button class="tool" data-tool="highlighter" title="Highlighter">${svg('<path d="M5 10.5l5.2-5.2a1.4 1.4 0 0 1 2 0l.5.5a1.4 1.4 0 0 1 0 2L7.5 13H4.6z"/><path d="M2.5 14.5h11"/>')}</button>
              <button class="tool" data-tool="eraser" title="Eraser">${svg('<path d="M6.6 13.5h6.9"/><path d="M9.2 3.6l3.2 3.2a1 1 0 0 1 0 1.4l-5 5H5l-2.2-2.2a1 1 0 0 1 0-1.4l5-5a1 1 0 0 1 1.4 0z"/>')}</button>
            </span>
            <span class="tool-div"></span>
            <span class="pen-set" data-pen-set>
            <button class="pen on" data-pen="#1d1d1f" style="background:#1d1d1f"></button>
            <button class="pen" data-pen="#0a84ff" style="background:#0a84ff"></button>
            <button class="pen" data-pen="#30d158" style="background:#30d158"></button>
            <button class="pen" data-pen="#ff453a" style="background:#ff453a"></button>
            <button class="pen" data-pen="#ff9f0a" style="background:#ff9f0a"></button>
            <button class="pen" data-pen="#bf5af2" style="background:#bf5af2"></button>
            <button class="pen" data-pen="#ff2d92" style="background:#ff2d92"></button>
            <button class="pen" data-pen="#64d2ff" style="background:#64d2ff"></button>
            <button class="pen" data-pen="#5e5ce6" style="background:#5e5ce6"></button>
            <button class="pen" data-pen="#ac8e68" style="background:#ac8e68"></button>
            <button class="pen" data-pen="#ffd60a" style="background:#ffd60a"></button>
            <button class="pen" data-pen="#ffffff" style="background:#fff;box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)"></button>
            </span>
            <span class="tool-div"></span>
            <span class="size-ctl"><input type="range" class="size-range" data-size min="1" max="24" step="1" value="3" aria-label="Brush size"><span class="size-val" data-size-val>3</span></span>
            <span class="sp"></span>
            <button class="sketch-clear" data-sketch-undo title="Undo">Undo</button>
            <button class="sketch-clear" data-sketch-export title="Download PNG">Export</button>
            <button class="sketch-clear" data-sketch-clear>Clear</button>
          </div>
          <canvas class="note-canvas" width="640" height="300"></canvas>
        </div>
      </div>`;
  }
  function bindNotes(root) {
    const app = root.querySelector("[data-notes]");
    if (!app) return;
    const listEl = app.querySelector("[data-note-list]");
    const editor = app.querySelector("[data-note-editor]");
    let currentId = null;

    function refreshList() {
      listEl.innerHTML = notesData().map(noteRow).join("");
      listEl.querySelectorAll("[data-note]").forEach(r => {
        r.classList.toggle("active", r.dataset.note === currentId);
        r.addEventListener("click", () => selectNote(r.dataset.note));
      });
    }
    function selectNote(id) {
      if (editor._commitSketch) editor._commitSketch();
      currentId = id;
      const n = notesData().find(x => x.id === id);
      if (!n) return;
      editor.innerHTML = noteEditorHTML(n);
      app.classList.add("reading");
      wireEditor(n);
      // The guestbook note ("Make your mark.") opens straight into drawing
      if (/make your mark/i.test(n.t || "")) {
        const w = editor.querySelector("[data-sketch]"), b = editor.querySelector("[data-note-draw]");
        if (w) { w.style.display = ""; if (b) b.classList.add("on"); }
      }
      refreshList();
    }
    function update(fn) {
      const d = notesData();
      const n = d.find(x => x.id === currentId);
      if (n) { fn(n); saveNotes(d); }
    }
    function wireEditor(n) {
      const title = editor.querySelector("[data-nt-title]");
      const body = editor.querySelector("[data-nt-body]");
      title.addEventListener("input", () => { update(x => x.t = title.textContent.trim()); refreshList(); });
      body.addEventListener("input", () => { update(x => x.d = body.innerHTML); refreshList(); });
      const backBtn = editor.querySelector("[data-note-back]");
      if (app.closest("#ios") || app.closest(".ios-app")) backBtn.style.display = "";
      backBtn.addEventListener("click", () => { commit(); app.classList.remove("reading"); currentId = null; refreshList(); editor.innerHTML = '<div class="notes-empty">Select a note, or create one</div>'; });
      editor.querySelector("[data-note-del]").addEventListener("click", () => {
        dirty = false; removeSketch(currentId);
        const d = notesData().filter(x => x.id !== currentId);
        saveNotes(d); currentId = null; app.classList.remove("reading");
        editor.innerHTML = '<div class="notes-empty">Select a note, or create one</div>';
        refreshList();
      });
      // drawing
      const wrap = editor.querySelector("[data-sketch]");
      const drawBtn = editor.querySelector("[data-note-draw]");
      const canvas = editor.querySelector(".note-canvas");
      const ctx2 = canvas.getContext("2d");
      let pen = "#1d1d1f", tool = "pen", size = 3, dirty = false, hue = 0, dist = 0;
      // Commit the finished sketch to the wall — once, on close/leave.
      const commit = () => {
        if (!dirty) return;
        dirty = false;
        try { commitSketch(n.id, canvas.toDataURL("image/png")); } catch (e) {}
      };
      editor._commitSketch = commit;
      const history = [];
      const pushHistory = () => { try { history.push(canvas.toDataURL("image/png")); if (history.length > 25) history.shift(); } catch (e) {} };
      if (n.ink) { const im = new Image(); im.onload = () => ctx2.drawImage(im, 0, 0); im.src = n.ink; }
      drawBtn.addEventListener("click", () => {
        const showing = wrap.style.display !== "none";
        if (showing) commit(); // closing the sketch panel = finished
        wrap.style.display = showing ? "none" : "";
        drawBtn.classList.toggle("on", !showing);
      });
      if (n.ink) drawBtn.classList.add("on");
      editor.querySelectorAll("[data-pen]").forEach(p => p.addEventListener("click", () => {
        pen = p.dataset.pen;
        editor.querySelectorAll("[data-pen]").forEach(x => x.classList.toggle("on", x === p));
      }));
      const sizeInput = editor.querySelector("[data-size]");
      const sizeVal = editor.querySelector("[data-size-val]");
      const TOOL_SIZE = { pen: 3, calligraphy: 6, marker: 10, pencil: 2, spray: 14, glow: 5, rainbow: 6, highlighter: 18, eraser: 16 };
      editor.querySelectorAll("[data-tool]").forEach(t => t.addEventListener("click", () => {
        tool = t.dataset.tool;
        editor.querySelectorAll("[data-tool]").forEach(x => x.classList.toggle("on", x === t));
        size = TOOL_SIZE[tool] || 3;
        sizeInput.value = size; sizeVal.textContent = size;
        if (wrap) wrap.dataset.toolActive = tool;
      }));
      sizeInput.addEventListener("input", () => { size = +sizeInput.value; sizeVal.textContent = size; });
      editor.querySelector("[data-sketch-undo]").addEventListener("click", () => {
        const prev = history.pop();
        ctx2.clearRect(0, 0, canvas.width, canvas.height);
        if (prev) { const im = new Image(); im.onload = () => { ctx2.drawImage(im, 0, 0); update(x => x.ink = canvas.toDataURL("image/png")); refreshList(); }; im.src = prev; }
        else { update(x => x.ink = null); refreshList(); }
      });
      editor.querySelector("[data-sketch-export]").addEventListener("click", () => {
        const out = document.createElement("canvas");
        out.width = canvas.width; out.height = canvas.height;
        const oc = out.getContext("2d");
        oc.fillStyle = "#fff"; oc.fillRect(0, 0, out.width, out.height);
        oc.drawImage(canvas, 0, 0);
        const a = document.createElement("a");
        a.download = ((n.t || "sketch").replace(/[^\w\u0600-\u06FF -]+/g, "").trim() || "sketch") + ".png";
        a.href = out.toDataURL("image/png");
        a.click();
      });
      editor.querySelector("[data-sketch-clear]").addEventListener("click", () => {
        pushHistory();
        ctx2.clearRect(0, 0, canvas.width, canvas.height);
        dirty = false; update(x => x.ink = null); removeSketch(n.id); refreshList();
      });
      let drawing = false, lx = 0, ly = 0;
      const pos = (e) => {
        const r = canvas.getBoundingClientRect();
        return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
      };
      const spray = (x, y) => {
        ctx2.save(); ctx2.fillStyle = pen; ctx2.globalAlpha = 0.55;
        const r = size * 1.6, dots = Math.max(8, size * 2);
        for (let i = 0; i < dots; i++) {
          const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
          ctx2.beginPath(); ctx2.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.7 + Math.random() * 0.9, 0, Math.PI * 2); ctx2.fill();
        }
        ctx2.restore();
      };
      canvas.addEventListener("pointerdown", (e) => { pushHistory(); drawing = true; [lx, ly] = pos(e); dist = 0; if (tool === "spray") spray(lx, ly); canvas.setPointerCapture(e.pointerId); });
      canvas.addEventListener("pointermove", (e) => {
        if (!drawing) return;
        const [x, y] = pos(e);
        if (tool === "spray") {
          const steps = Math.max(1, Math.floor(Math.hypot(x - lx, y - ly) / 4));
          for (let i = 1; i <= steps; i++) spray(lx + (x - lx) * i / steps, ly + (y - ly) * i / steps);
          lx = x; ly = y; return;
        }
        ctx2.save();
        ctx2.lineCap = tool === "marker" || tool === "highlighter" ? "butt" : "round";
        ctx2.lineJoin = "round";
        ctx2.lineWidth = size;
        if (tool === "eraser") { ctx2.globalCompositeOperation = "destination-out"; ctx2.strokeStyle = "rgba(0,0,0,1)"; }
        else if (tool === "highlighter") { ctx2.globalAlpha = 0.18; ctx2.strokeStyle = pen; }
        else if (tool === "marker") { ctx2.globalAlpha = 0.75; ctx2.strokeStyle = pen; }
        else if (tool === "pencil") { ctx2.globalAlpha = 0.55; ctx2.strokeStyle = pen; }
        else if (tool === "rainbow") {
          dist += Math.hypot(x - lx, y - ly);
          hue = (dist * 1.2) % 360;
          ctx2.strokeStyle = `hsl(${hue} 90% 55%)`;
        }
        else if (tool === "glow") {
          ctx2.strokeStyle = pen;
          ctx2.shadowColor = pen; ctx2.shadowBlur = size * 2.4;
        }
        else if (tool === "calligraphy") {
          const sp = Math.hypot(x - lx, y - ly);
          ctx2.lineWidth = Math.max(1, size * 1.6 - Math.min(sp, size * 1.2));
          ctx2.strokeStyle = pen;
        }
        else ctx2.strokeStyle = pen;
        ctx2.beginPath(); ctx2.moveTo(lx, ly); ctx2.lineTo(x, y); ctx2.stroke();
        if (tool === "glow") { ctx2.shadowBlur = 0; ctx2.globalAlpha = 0.9; ctx2.lineWidth = Math.max(1, size * 0.45); ctx2.strokeStyle = "#fff"; ctx2.beginPath(); ctx2.moveTo(lx, ly); ctx2.lineTo(x, y); ctx2.stroke(); }
        ctx2.restore();
        lx = x; ly = y;
      });
      const stop = () => {
        if (!drawing) return;
        drawing = false;
        const url = canvas.toDataURL("image/png");
        dirty = true;
        update(x => x.ink = url); refreshList();
      };
      canvas.addEventListener("pointerup", stop);
      canvas.addEventListener("pointercancel", stop);
    }
    app.querySelector("[data-note-new]").addEventListener("click", () => {
      const d = notesData();
      const n = { id: "n" + Date.now(), t: "", d: "", ink: null, ts: Date.now() };
      d.unshift(n); saveNotes(d);
      selectNote(n.id);
      const t = editor.querySelector("[data-nt-title]"); if (t) t.focus();
    });
    refreshList();
  }

  /* ---------- visitor sketch wall (cloud when configured, else local) ----------
     A sketch is committed ONCE, when the user finishes with it (closes the
     sketch panel, switches note, or leaves) — never on every stroke. Each note
     owns one stable record id, so re-editing updates that record.            */
  let wallCache = null;
  function recIds() { return LS.get("sketchIds", {}); }
  function recIdFor(noteId) {
    const m = recIds();
    if (!m[noteId]) { m[noteId] = uuid(); LS.set("sketchIds", m); }
    return m[noteId];
  }
  function sketchWall() { return wallCache || LS.get("sketchwall", []); }
  function paintWalls() { document.querySelectorAll("[data-wall]").forEach(renderWall); }
  async function refreshWall() {
    if (!cloudOn()) { wallCache = LS.get("sketchwall", []); paintWalls(); return; }
    try { wallCache = await cloudList(); } catch (e) { wallCache = LS.get("sketchwall", []); }
    paintWalls();
  }
  // Called only on commit (finish drawing), not per stroke.
  function commitSketch(noteId, dataURL) {
    if (!dataURL) return;
    const recId = recIdFor(noteId);
    const w = LS.get("sketchwall", []);
    const i = w.findIndex(x => x.id === recId);
    const entry = { id: recId, u: dataURL, ts: Date.now() };
    if (i > -1) w[i] = entry; else w.unshift(entry);
    LS.set("sketchwall", w.slice(0, 24));
    if (!cloudOn()) { wallCache = LS.get("sketchwall", []); paintWalls(); return; }
    cloudSave(recId, dataURL).then(refreshWall).catch(() => { wallCache = LS.get("sketchwall", []); paintWalls(); });
  }
  function removeSketch(noteId) {
    const m = recIds(); const recId = m[noteId];
    if (!recId) return;
    LS.set("sketchwall", LS.get("sketchwall", []).filter(x => x.id !== recId));
    delete m[noteId]; LS.set("sketchIds", m);
    if (cloudOn()) cloudDelete(recId).then(refreshWall);
    else { wallCache = LS.get("sketchwall", []); paintWalls(); }
  }
  function renderWall(el) {
    const w = sketchWall();
    el.innerHTML = w.length
      ? w.map(x => `<figure class="wall-item"><img src="${x.u}" alt="Visitor sketch"><figcaption>${fmtDate(x.ts)}</figcaption></figure>`).join("")
      : `<div class="wall-empty">Nothing here yet — the first doodle could be yours.</div>`;
  }

  function galleryPage() {
    return `<div class="page" style="max-width:720px"><h1>Sketch wall</h1>
      <div class="sub">🎨 Every drawing made in Notes lands here${cloudOn() ? " — shared with every visitor" : ""}.</div>
      <div class="wall-grid" data-wall></div></div>`;
  }

  function settingsPage() {
    const cur = LS.get("wallpaper", "dunes");
    return `<div class="settings-body">
      <h1 style="font-family:var(--font-display);font-size:22px;font-weight:var(--weight-bold);margin:0 0 4px">Wallpaper</h1>
      <div class="sub" style="color:var(--text-secondary);font-size:13.5px;margin-bottom:16px">Choose a background, or drop your own image.</div>
      <div class="wp-grid">
        ${WALLPAPERS.map(w => `<div class="wp-opt${cur === w.id ? ' active' : ''}" data-wp="${w.id}"><img src="${w.url}" alt=""></div>`).join("")}
        <div class="wp-opt" data-wp="custom" style="padding:0">${slot("custom-wp", "Drop your own", 'fit="cover"')}</div>
      </div>
      <div style="font-size:12px;color:var(--text-tertiary);margin-top:14px">Tip: drop any image onto the last tile to use it as your desktop background.</div>
    </div>`;
  }

  /* ================= WINDOW MANAGER ================= */
  const winLayer = document.getElementById("windows");
  const openWindows = {}; // id -> {el, app}
  let zTop = 10;
  let focused = null;

  function focus(id) {
    Object.values(openWindows).forEach(w => { w.el.classList.add("inactive"); });
    const w = openWindows[id];
    if (!w) return;
    w.el.classList.remove("inactive");
    w.el.style.zIndex = ++zTop;
    focused = id;
    setMenuApp(APPS[w.appId] ? APPS[w.appId].menu : "Finder");
    updateDockRunning();
  }

  function openApp(appId, opts) {
    opts = opts || {};
    if (isIOS()) { iosOpen(appId); return; }
    if (openWindows[appId] && !opts.force) { // already open → focus / un-minimize
      const w = openWindows[appId];
      w.el.classList.remove("minimizing");
      w.el.style.display = "flex";
      reveal(w.el);
      focus(appId);
      return;
    }
    const app = APPS[appId];
    if (!app) return;
    const el = document.createElement("div");
    el.className = "window";
    const W = Math.min(app.w, window.innerWidth - 40);
    const H = Math.min(app.h, window.innerHeight - 110);
    el.style.width = W + "px"; el.style.height = H + "px";
    const n = Object.keys(openWindows).length;
    const left = Math.max(20, (window.innerWidth - W) / 2 + (n % 3) * 28 - 28);
    const top = Math.max(40, (window.innerHeight - H) / 2 - 20 + (n % 3) * 26 - 26);
    el.style.left = left + "px"; el.style.top = top + "px";

    const hasSidebar = app.sidebar;
    el.innerHTML = `
      <div class="titlebar grab">
        <span class="traffic">
          <button class="tl close" title="Close">${svg('<path d="M5 5l6 6M11 5l-6 6" />',8,8)}</button>
          <button class="tl min" title="Minimize">${svg('<path d="M5 8h6" />',8,8)}</button>
          <button class="tl zoom" title="Zoom">${svg('<path d="M6 6h4v4z M10 10H6V6" fill="currentColor" stroke="none"/>',8,8)}</button>
        </span>
        ${hasSidebar ? '' : `<span class="win-title">${app.title}</span>`}
        <span class="tb-spacer"></span>
      </div>
      <div class="win-frame" style="flex:1;min-height:0;display:flex">${app.render()}</div>`;
    winLayer.appendChild(el);
    openWindows[appId] = { el, appId };

    wireWindow(appId, el);
    focus(appId);
    reveal(el);
    updateDockRunning();
  }

  // Force a reflow then add .open on a timeout — reliable even when
  // requestAnimationFrame is throttled (offscreen/background iframe).
  function reveal(el) {
    void el.offsetWidth;
    setTimeout(() => el.classList.add("open"), 10);
  }

  function closeApp(appId) {
    const w = openWindows[appId];
    if (!w) return;
    if (w.el._flushSketch) w.el._flushSketch();
    w.el.classList.add("closing");
    setTimeout(() => {
      w.el.remove(); delete openWindows[appId]; updateDockRunning();
      if (!Object.keys(openWindows).length) { focused = null; setMenuApp("Finder"); }
    }, 240);
  }
  function minimizeApp(appId) {
    const w = openWindows[appId];
    if (!w) return;
    w.el.classList.add("minimizing"); w.el.classList.remove("open");
    setTimeout(() => { w.el.style.display = "none"; }, 380);
  }
  function zoomApp(appId) {
    const w = openWindows[appId]; if (!w) return;
    const el = w.el;
    if (el.dataset.zoomed === "1") {
      el.style.left = el.dataset.px; el.style.top = el.dataset.py;
      el.style.width = el.dataset.pw; el.style.height = el.dataset.ph;
      el.dataset.zoomed = "0";
    } else {
      el.dataset.px = el.style.left; el.dataset.py = el.style.top;
      el.dataset.pw = el.style.width; el.dataset.ph = el.style.height;
      el.style.transition = "left .24s ease, top .24s ease, width .24s ease, height .24s ease";
      el.style.left = "20px"; el.style.top = "36px";
      el.style.width = (window.innerWidth - 40) + "px";
      el.style.height = (window.innerHeight - 110) + "px";
      el.dataset.zoomed = "1";
      setTimeout(() => { el.style.transition = ""; }, 260);
    }
  }

  function wireWindow(appId, el) {
    el.addEventListener("mousedown", () => focus(appId), true);
    el.querySelector(".tl.close").addEventListener("click", (e) => { e.stopPropagation(); closeApp(appId); });
    el.querySelector(".tl.min").addEventListener("click", (e) => { e.stopPropagation(); minimizeApp(appId); });
    el.querySelector(".tl.zoom").addEventListener("click", (e) => { e.stopPropagation(); zoomApp(appId); });

    // drag by titlebar
    const bar = el.querySelector(".titlebar");
    let sx, sy, ox, oy, dragging = false;
    bar.addEventListener("mousedown", (e) => {
      if (e.target.closest(".tl")) return;
      dragging = true; el.classList.add("dragging");
      sx = e.clientX; sy = e.clientY; ox = parseFloat(el.style.left); oy = parseFloat(el.style.top);
      e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      let nx = ox + (e.clientX - sx), ny = oy + (e.clientY - sy);
      ny = Math.max(28, ny);
      nx = Math.min(Math.max(-el.offsetWidth + 120, nx), window.innerWidth - 120);
      el.style.left = nx + "px"; el.style.top = ny + "px";
    });
    window.addEventListener("mouseup", () => { if (dragging) { dragging = false; el.classList.remove("dragging"); } });

    wireContent(el);
  }

  // Shared content bindings — used by desktop windows AND iOS panels.
  function wireContent(el) {
    el.querySelectorAll("[data-open]").forEach(n => n.addEventListener("click", () => openApp(n.dataset.open)));
    el.querySelectorAll("[data-nav]").forEach(n => n.addEventListener("click", () => navHome(el)));
    el.querySelectorAll("[data-contact-send]").forEach(n => n.addEventListener("click", () => {
      const ta = n.closest(".page").querySelector("[data-contact-msg]");
      const body = (ta && ta.value.trim()) ? ta.value.trim() : "";
      window.location.href = "mailto:farafaradrahimi@gmail.com?subject=" + encodeURIComponent("Project Inquiry") + (body ? "&body=" + encodeURIComponent(body) : "");
    }));
    bindProjectCards(el);
    const back = el.querySelector("[data-back]");
    if (back) back.addEventListener("click", () => navHome(el));
    bindCopy(el);
    bindWallpaper(el);
    bindNotes(el);
    const ed = el.querySelector("[data-note-editor]");
    if (ed) {
      const flush = () => { if (ed._commitSketch) ed._commitSketch(); };
      window.addEventListener("pagehide", flush);
      window.addEventListener("beforeunload", flush);
      el._flushSketch = flush;
    }
    if (el.querySelector("[data-wall]")) { el.querySelectorAll("[data-wall]").forEach(renderWall); refreshWall(); }
  }

  function bindProjectCards(el) {
    el.querySelectorAll("[data-proj]").forEach(c => c.addEventListener("click", () => {
      const p = PROJECTS.find(x => x.id === c.dataset.proj);
      if (!p) return;
      const scroll = el.querySelector("[data-scroll]");
      scroll.innerHTML = caseStudy(p);
      scroll.scrollTop = 0;
      const title = el.querySelector("[data-title]"); if (title) title.textContent = p.title;
      const count = el.querySelector("[data-count]"); if (count) count.textContent = "";
      const back = el.querySelector("[data-back]"); if (back) back.style.visibility = "visible";
    }));
  }
  function navHome(el) {
    const scroll = el.querySelector("[data-scroll]");
    scroll.innerHTML = projectGrid();
    scroll.scrollTop = 0;
    bindProjectCards(el);
    scroll.querySelectorAll("[data-open]").forEach(n => n.addEventListener("click", () => openApp(n.dataset.open)));
    const title = el.querySelector("[data-title]"); if (title) title.textContent = "Projects";
    const count = el.querySelector("[data-count]"); if (count) count.textContent = PROJECTS.length + " items";
    const back = el.querySelector("[data-back]"); if (back) back.style.visibility = "hidden";
  }

  function bindCopy(el) {
    el.querySelectorAll("[data-copy]").forEach(b => b.addEventListener("click", () => {
      const v = b.dataset.copy;
      navigator.clipboard && navigator.clipboard.writeText(v).catch(() => {});
      const old = b.textContent; b.textContent = "Copied"; b.classList.add("done");
      setTimeout(() => { b.textContent = old; b.classList.remove("done"); }, 1400);
    }));
  }

  function bindWallpaper(el) {
    el.querySelectorAll("[data-wp]").forEach(o => o.addEventListener("click", () => {
      const id = o.dataset.wp;
      if (id === "custom") return; // handled via image-slot poll below
      el.querySelectorAll("[data-wp]").forEach(x => x.classList.remove("active"));
      o.classList.add("active");
      setWallpaper(WALLPAPERS.find(w => w.id === id).url, id);
    }));
    // custom drop → poll the slot's internal image for a dropped dataURL
    const customSlot = el.querySelector("#custom-wp");
    if (customSlot) {
      let last = "";
      const timer = setInterval(() => {
        if (!el.isConnected) { clearInterval(timer); return; }
        const src = customSlot._img && customSlot._img.src;
        if (src && src !== last && src.indexOf("data:") === 0) {
          last = src;
          setWallpaper(src, "custom");
          el.querySelectorAll("[data-wp]").forEach(x => x.classList.remove("active"));
          const c = el.querySelector('[data-wp="custom"]'); if (c) c.classList.add("active");
        }
      }, 700);
    }
  }

  /* ================= WALLPAPER ================= */
  function setWallpaper(url, id) {
    const wp = document.getElementById("wallpaper");
    wp.style.filter = "brightness(.85) blur(6px)";
    const img = new Image();
    img.onload = () => { wp.style.backgroundImage = `url("${url}")`; wp.style.filter = "none"; };
    img.onerror = () => { wp.style.filter = "none"; };
    img.src = url;
    if (id) LS.set("wallpaper", id === "custom" ? "custom" : id);
    if (id === "dark" || id === "dunes") document.documentElement.setAttribute("data-theme", "dark");
    else if (id) document.documentElement.removeAttribute("data-theme");
    if (id === "custom") LS.set("wallpaperCustom", url);
  }

  /* ================= DOCK ================= */
  const DOCK = [
    { app: "projects", label: "Projects", icon: "assets/icons/finder.png" },
    { app: "notes", label: "Notes", icon: "assets/icons/notes.png" },
    { app: "photos", label: "Gallery", icon: "assets/icons/photos.png" },
    { app: "contact", label: "Contact", icon: "assets/icons/mail.png" },
    { sep: true },
    { app: "settings", label: "Wallpaper", icon: "assets/icons/settings.png" },
    { app: "__trash", label: "Trash", icon: "assets/icons/trash-empty.png" }
  ];
  function buildDock() {
    const dock = document.getElementById("dock");
    dock.innerHTML = "";
    DOCK.forEach(d => {
      if (d.sep) { const s = document.createElement("div"); s.className = "dock-sep"; dock.appendChild(s); return; }
      const item = document.createElement("div");
      item.className = "dock-item"; item.dataset.app = d.app;
      item.innerHTML = `<span class="tip">${d.label}</span><img src="${d.icon}" alt="${d.label}"><span class="run"></span>`;
      item.querySelector("img").addEventListener("click", () => {
        item.classList.remove("bounce"); void item.offsetWidth; item.classList.add("bounce");
        setTimeout(() => item.classList.remove("bounce"), 520);
        if (d.app === "__trash") return; openApp(d.app);
      });
      dock.appendChild(item);
    });
    // magnification
    const imgs = () => Array.from(dock.querySelectorAll(".dock-item img"));
    dock.addEventListener("mousemove", (e) => {
      imgs().forEach(img => {
        const r = img.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const d = Math.abs(e.clientX - cx);
        let s = 1;
        if (d < 40) s = 1.5; else if (d < 80) s = 1.32; else if (d < 130) s = 1.14; else if (d < 180) s = 1.04;
        img.style.transform = `scale(${s}) translateY(${(s - 1) * -14}px)`;
      });
    });
    dock.addEventListener("mouseleave", () => imgs().forEach(img => img.style.transform = ""));
  }
  function updateDockRunning() {
    document.querySelectorAll("#dock .dock-item").forEach(it => {
      const running = openWindows[it.dataset.app] && document.getElementById && true;
      it.classList.toggle("running", !!openWindows[it.dataset.app]);
    });
  }

  /* ================= MENU BAR ================= */
  function setMenuApp(name) { const e = document.getElementById("mb-app"); if (e) e.textContent = name || "Finder"; }
  function tickClock() {
    const d = new Date();
    const days = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
    let h = d.getHours(); const m = d.getMinutes();
    const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
    const c = document.getElementById("clock"); if (c) c.textContent = `${days[d.getDay()]} ${h}:${String(m).padStart(2,"0")} ${ap}`;
    const it = document.getElementById("ios-time"); if (it) it.textContent = `${h}:${String(m).padStart(2,"0")}`;
  }

  /* ================= DESKTOP ICONS ================= */
  function bindDesktopIcons() {
    document.querySelectorAll(".desk-icon").forEach(ic => {
      ic.addEventListener("click", (e) => {
        e.stopPropagation();
        document.querySelectorAll(".desk-icon").forEach(x => x.classList.remove("selected"));
        ic.classList.add("selected");
      });
      ic.addEventListener("dblclick", () => openApp(ic.dataset.app));
    });
    document.getElementById("desktop").addEventListener("mousedown", (e) => {
      if (e.target.closest(".desk-icon")) return;
      document.querySelectorAll(".desk-icon").forEach(x => x.classList.remove("selected"));
    });
  }

  /* ================= CONTEXT MENU ================= */
  function bindContextMenu() {
    const ctx = document.getElementById("ctx");
    document.getElementById("desktop").addEventListener("contextmenu", (e) => {
      if (e.target.closest(".window") || e.target.closest("#dock")) return;
      e.preventDefault();
      ctx.style.left = Math.min(e.clientX, window.innerWidth - 220) + "px";
      ctx.style.top = Math.min(e.clientY, window.innerHeight - 200) + "px";
      ctx.classList.add("show");
    });
    document.addEventListener("click", () => ctx.classList.remove("show"));
    ctx.querySelectorAll("[data-ctx]").forEach(i => i.addEventListener("click", () => {
      const a = i.dataset.ctx;
      if (a === "wallpaper") openApp("settings");
      if (a === "about") openApp("about");
    }));
  }

  /* ================= iOS SHELL (mobile) ================= */
  function isIOS() { return document.body.classList.contains("ios-mode"); }
  const IOS_HOME = ["projects", "about", "resume", "photos", "settings"];
  const IOS_DOCK = ["projects", "notes", "photos", "contact"];
  function iosIconHTML(id) {
    const a = APPS[id];
    if (a.dockIcon) return `<span class="ic"><img src="${a.dockIcon}" alt=""></span>`;
    const c = a.color || "var(--accent)";
    return `<span class="ic"><span class="glyph" style="background:linear-gradient(160deg, color-mix(in srgb, ${c} 80%, #fff), ${c})">${a.glyph || ICON.grid}</span></span>`;
  }
  function buildIOSHome() {
    const home = document.getElementById("ios-home");
    const dock = document.getElementById("ios-dock");
    if (!home || home.dataset.built) return;
    home.dataset.built = "1";
    home.innerHTML = IOS_HOME.map(id => `<div class="ios-icon" data-ios-app="${id}">${iosIconHTML(id)}<span class="nm">${APPS[id].title}</span></div>`).join("");
    dock.innerHTML = IOS_DOCK.map(id => `<div class="ios-icon" data-ios-app="${id}">${iosIconHTML(id)}<span class="nm">${APPS[id].title}</span></div>`).join("");
    document.querySelectorAll("[data-ios-app]").forEach(t => t.addEventListener("click", () => iosOpen(t.dataset.iosApp)));
    const hb = document.getElementById("ios-home-bar");
    if (hb) hb.addEventListener("click", iosCloseTop);
  }
  const iosStack = [];
  function iosOpen(appId) {
    const app = APPS[appId]; if (!app) return;
    const existing = iosStack.find(p => p.appId === appId);
    if (existing) { existing.el.classList.add("open"); return; }
    const el = document.createElement("div");
    el.className = "ios-app";
    el.innerHTML = `
      <div class="ios-nav">
        <button class="ios-back">${ICON.chevL}<span>Home</span></button>
        <span class="ttl">${app.title}</span>
      </div>
      <div class="ios-body">${app.render()}</div>`;
    document.getElementById("ios-apps").appendChild(el);
    iosStack.push({ appId, el });
    el.querySelector(".ios-back").addEventListener("click", () => iosClose(appId));
    wireContent(el);
    void el.offsetWidth;
    setTimeout(() => el.classList.add("open"), 10);
  }
  function iosClose(appId) {
    const i = iosStack.findIndex(p => p.appId === appId);
    if (i < 0) return;
    const { el } = iosStack[i];
    if (el._flushSketch) el._flushSketch();
    el.classList.add("closing"); el.classList.remove("open");
    setTimeout(() => { el.remove(); }, 340);
    iosStack.splice(i, 1);
  }
  function iosCloseTop() { if (iosStack.length) iosClose(iosStack[iosStack.length - 1].appId); }
  function initIOS() {
    const mq = window.matchMedia("(max-width: 740px)");
    const apply = () => {
      document.body.classList.toggle("ios-mode", mq.matches);
    };
    buildIOSHome();
    apply();
    mq.addEventListener ? mq.addEventListener("change", apply) : mq.addListener(apply);
  }

  /* ================= DESKTOP WIDGETS =================
     Clock + weather (small) and a Gallery widget that cycles through the
     sketch-wall images, falling back to portfolio shots when it's empty. */
  // Live weather via Open-Meteo (no key). Values below are the offline fallback.
  const WEATHER = { city: "—", lat: 35.6892, lon: 51.389, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    temp: "–", cond: "Locating…", code: 0, day: 1, hi: "–", lo: "–", hours: [] };
  /* Resolve the visitor's own city/coords: IP lookup first (silent, no prompt),
     then their browser timezone geocoded as a fallback. Cached for a day. */
  async function resolveLocation() {
    const cached = LS.get("geo", null);
    if (cached && Date.now() - cached.at < 864e5) { Object.assign(WEATHER, cached.v); return; }
    const save = (v) => { Object.assign(WEATHER, v); LS.set("geo", { at: Date.now(), v: v }); };
    try {
      const r = await fetch("https://ipapi.co/json/");
      if (r.ok) {
        const j = await r.json();
        if (j && j.latitude != null && j.city) {
          save({ city: j.city, lat: j.latitude, lon: j.longitude, tz: j.timezone || WEATHER.tz });
          return;
        }
      }
    } catch (e) {}
    try {
      const name = (WEATHER.tz.split("/").pop() || "").replace(/_/g, " ");
      const r = await fetch("https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=" + encodeURIComponent(name));
      const j = await r.json();
      const g = j && j.results && j.results[0];
      if (g) save({ city: g.name, lat: g.latitude, lon: g.longitude, tz: g.timezone || WEATHER.tz });
    } catch (e) {}
  }
  const WMO = {
    0: "Clear", 1: "Mostly Clear", 2: "Partly Cloudy", 3: "Cloudy", 45: "Fog", 48: "Fog",
    51: "Drizzle", 53: "Drizzle", 55: "Drizzle", 61: "Light Rain", 63: "Rain", 65: "Heavy Rain",
    71: "Light Snow", 73: "Snow", 75: "Heavy Snow", 80: "Showers", 81: "Showers", 82: "Showers",
    95: "Thunderstorms", 96: "Thunderstorms", 99: "Thunderstorms"
  };
  function wxIcon(code, isDay) {
    const s = (p, f) => `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="${f}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
    const sun = '<circle cx="12" cy="12" r="4.4" fill="#ffd76a" stroke="none"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6"/>';
    const moon = '<path d="M20 14.4A8.2 8.2 0 0 1 9.6 4 8.4 8.4 0 1 0 20 14.4z" fill="#ffe7a8" stroke="none"/>';
    const cloud = '<path d="M7.2 18.5h9.4a3.9 3.9 0 0 0 .3-7.8 5.6 5.6 0 0 0-10.7 1.2 3.4 3.4 0 0 0 1 6.6z" fill="#fff" stroke="none"/>';
    if (code >= 95) return s(cloud + '<path d="M12.6 13.4 10.4 17h3l-2 3.6" stroke="#ffd76a" stroke-width="1.6"/>', "none");
    if (code >= 71 && code <= 77) return s(cloud + '<path d="M9 20.4h.01M12.4 21.4h.01M15.8 20.4h.01" stroke="#fff" stroke-width="2.4"/>', "none");
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 86)) return s(cloud + '<path d="M9.6 19.6 8.6 22M13 19.6 12 22M16.4 19.6 15.4 22" stroke="#dff0ff" stroke-width="1.8"/>', "none");
    if (code >= 45 && code <= 48) return s(cloud + '<path d="M6.6 20.6h10.8M8.4 22.6h7.4" stroke="#e6eef7" stroke-width="1.6"/>', "none");
    if (code === 3) return s(cloud, "none");
    if (code === 1 || code === 2) return s((isDay ? sun : moon) + '<path d="M9.6 19.4h7.6a3.4 3.4 0 0 0 .2-6.8 4.9 4.9 0 0 0-9.3 1 3 3 0 0 0 1.5 5.8z" fill="#fff" stroke="none"/>', "none");
    return s(isDay ? sun : moon, "none");
  }
  async function loadWeather() {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER.lat}&longitude=${WEATHER.lon}`
      + "&current=temperature_2m,is_day,weather_code&hourly=temperature_2m,weather_code"
      + "&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1";
    const r = await fetch(url);
    if (!r.ok) throw new Error("weather");
    const j = await r.json();
    const now = j.current, hourly = j.hourly, daily = j.daily;
    WEATHER.temp = Math.round(now.temperature_2m);
    WEATHER.code = now.weather_code;
    WEATHER.day = now.is_day;
    WEATHER.cond = WMO[now.weather_code] || "—";
    WEATHER.hi = Math.round(daily.temperature_2m_max[0]);
    WEATHER.lo = Math.round(daily.temperature_2m_min[0]);
    const start = hourly.time.findIndex(t => t.slice(0, 13) === now.time.slice(0, 13));
    const i0 = start < 0 ? 0 : start;
    const label = (t) => { const h = +t.slice(11, 13); return (h % 12 || 12) + (h < 12 ? "AM" : "PM"); };
    WEATHER.hours = [["Now", WEATHER.temp]].concat([1, 2, 3]
      .filter(k => hourly.time[i0 + k])
      .map(k => [label(hourly.time[i0 + k]), Math.round(hourly.temperature_2m[i0 + k])]));
  }
  function paintWeather(host) {
    const el = (host || document).querySelector(".w-weather");
    if (!el) return;
    el.innerHTML = `<div class="top"><div><div class="city">${WEATHER.city}</div><div class="now">${WEATHER.temp}°</div></div>${wxIcon(WEATHER.code, WEATHER.day)}</div>
      <div class="cond">${WEATHER.cond}</div>
      <div class="hl">H:${WEATHER.hi}°  L:${WEATHER.lo}°</div>
      <div class="hours">${WEATHER.hours.map(h => `<div><span class="t">${h[0]}</span><span class="d">${h[1]}°</span></div>`).join("")}</div>`;
    el.classList.toggle("night", !WEATHER.day);
  }
  const GALLERY_FALLBACK = [
    { u: "assets/marco/logo.jpg", t: "Marco" },
    { u: "assets/marco/stationery.jpg", t: "Marco — Stationery" },
    { u: "assets/marco/cards.jpg", t: "Marco — Cards" },
    { u: "assets/maya-ai.png", t: "Maya" },
    { u: "assets/maya-build.png", t: "Maya — Build" },
    { u: "assets/maya-growth.png", t: "Maya — Growth" }
  ];
  function galleryShots() {
    const w = sketchWall();
    if (w.length) return w.map(x => ({ u: x.u, t: "Sketch", ts: x.ts }));
    return GALLERY_FALLBACK;
  }
  function clockSVG() {
    let ticks = "";
    for (let i = 0; i < 60; i++) {
      const a = i * 6 * Math.PI / 180, big = i % 5 === 0;
      const r1 = big ? 40 : 43, r2 = 46;
      ticks += `<line class="tick${big ? ' h' : ''}" x1="${(50 + r1 * Math.sin(a)).toFixed(2)}" y1="${(50 - r1 * Math.cos(a)).toFixed(2)}" x2="${(50 + r2 * Math.sin(a)).toFixed(2)}" y2="${(50 - r2 * Math.cos(a)).toFixed(2)}"/>`;
    }
    return `<svg viewBox="0 0 100 100" role="img" aria-label="Clock"><circle class="face" cx="50" cy="50" r="49"/>${ticks}
      <text class="city" data-clock-city x="50" y="72">${WEATHER.city}</text>
      <line class="hand" data-hand="h" x1="50" y1="55" x2="50" y2="27" stroke-width="4"/>
      <line class="hand" data-hand="m" x1="50" y1="57" x2="50" y2="16" stroke-width="3"/>
      <line class="sec" data-hand="s" x1="50" y1="61" x2="50" y2="14"/>
      <circle class="pin" cx="50" cy="50" r="3.4"/><circle class="pin-in" cx="50" cy="50" r="1.3"/></svg>`;
  }
  function buildWidgets() {
    const host = document.getElementById("widgets");
    if (!host) return;
    const shots = galleryShots();
    host.innerHTML = `
      <div class="widget sm w-clock" data-open-widget="settings">${clockSVG()}</div>
      <div class="widget sm w-weather"></div>
      <div class="widget md w-gallery" data-open-widget="photos">
        <div class="hero">
          ${shots.map((s, i) => `<img src="${s.u}" alt="" class="${i === 0 ? 'on' : ''}">`).join("")}
          ${shots.length ? '' : '<div class="empty">No photos yet — draw one in Notes and it lands here.</div>'}
          <div class="veil"></div>
          <div class="meta"><div class="t">Gallery</div><div class="s" data-shot-title>${shots.length ? shots[0].t : ""}</div></div>
        </div>
        ${shots.length > 1 ? `<div class="rail">${shots.slice(1, 4).map(s => `<i style="background-image:url('${s.u}')"></i>`).join("")}</div>` : ""}
      </div>`;
    paintWeather(host);
    const refreshAll = () => {
      const c = host.querySelector("[data-clock-city]");
      if (c) c.textContent = WEATHER.city;
      return loadWeather().then(() => paintWeather(host)).catch(() => {
        WEATHER.cond = "Unavailable"; paintWeather(host);
      });
    };
    resolveLocation().then(refreshAll);
    setInterval(refreshAll, 15 * 60 * 1000);
    host.querySelectorAll("[data-open-widget]").forEach(w =>
      w.addEventListener("click", () => openApp(w.dataset.openWidget)));

    const hands = {
      h: host.querySelector('[data-hand="h"]'),
      m: host.querySelector('[data-hand="m"]'),
      s: host.querySelector('[data-hand="s"]')
    };
    const tick = () => {
      let h, m, s;
      try {
        const p = new Intl.DateTimeFormat("en-US", { timeZone: WEATHER.tz, hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })
          .formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {});
        h = +p.hour % 12; m = +p.minute; s = +p.second;
      } catch (e) {
        const d = new Date(); h = d.getHours() % 12; m = d.getMinutes(); s = d.getSeconds();
      }
      const min = m + s / 60, hr = h + min / 60;
      hands.h.style.transform = `rotate(${hr * 30}deg)`;
      hands.m.style.transform = `rotate(${min * 6}deg)`;
      hands.s.style.transform = `rotate(${s * 6}deg)`;
    };
    tick(); setInterval(tick, 1000);

    const imgs = Array.from(host.querySelectorAll(".w-gallery .hero img"));
    const cap = host.querySelector("[data-shot-title]");
    if (imgs.length > 1) {
      let i = 0;
      setInterval(() => {
        imgs[i].classList.remove("on");
        i = (i + 1) % imgs.length;
        imgs[i].classList.add("on");
        if (cap) cap.textContent = shots[i].t;
      }, 6000);
    }
  }

  /* ================= BOOT ================= */
  function boot() {
    // restore wallpaper
    if (!LS.get("wpDunesDefault", "")) { LS.set("wallpaper", "dunes"); LS.set("wpDunesDefault", "1"); }
    const wpId = LS.get("wallpaper", "dunes");
    let url = "assets/wallpaper-dunes.jpg";
    if (wpId === "fog") url = "assets/wallpaper-fog.jpg";
    else if (wpId === "light") url = "assets/wallpaper-light.png";
    else if (wpId === "dark") url = "assets/wallpaper-dark.png";
    else if (wpId === "custom") url = LS.get("wallpaperCustom", url) || url;
    document.getElementById("wallpaper").style.backgroundImage = `url("${url}")`;
    if (wpId === "dark" || wpId === "dunes") document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");

    buildDock(); bindDesktopIcons(); bindContextMenu(); buildWidgets();
    initIOS();
    tickClock(); setInterval(tickClock, 1000 * 20);
    setMenuApp("Finder");

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delay = reduce ? 200 : 1900;
    setTimeout(() => {
      document.body.classList.add("booted");
      setTimeout(() => document.body.classList.add("boot-done"), 100);
      // gentle first-run hint: open Projects after boot
      if (!LS.get("visited", false) && !isIOS()) { LS.set("visited", true); setTimeout(() => openApp("projects"), reduce ? 300 : 900); }
    }, delay);
  }

  // expose a couple of handles for menu bar buttons
  window.FarraOS = { open: openApp, iosOpen };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
