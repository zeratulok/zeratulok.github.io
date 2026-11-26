const FILES = {
  "about.txt": `<span class="heading">Sandor Norbert Pinter</span>
Senior Software Engineer

Senior Software Engineer with over 20 years of experience delivering
backend and full-stack solutions, including 12+ years at Sky. Currently
part of the PCMS/ATOM team, building and operating Java-based
microservices on AWS and Kubernetes that underpin Sky's Single Platform
multi-tenant streaming services (NOW, SkyShowtime, Peacock).

Strong background in CI/CD automation (GitHub Actions), event-driven
architecture (Kafka), test automation, and DevOps practices, with a
track record of technical leadership, mentoring and cross-team delivery.`,

  "contact.txt": `<span class="heading">Contact</span>
Email    : pinter.sandor.norbert@gmail.com
Phone    : +44 7766 195638
Location : Twickenham, London, United Kingdom
Website  : https://zeratulok.github.io/`,

  "skills.txt": `<span class="heading">Technical Skills</span>
Cloud & Platform   : AWS, Kubernetes, Sky Core Platform, VMware, Docker, CloudFoundry
CI/CD & Automation : GitHub Actions, Jenkins/Hudson, Bamboo, TeamCity, Ansible
Languages          : Java (8-21), Python, JavaScript/TypeScript, SQL, Shell, C/C++
Messaging & Data   : Apache Kafka, JMS, PostgreSQL, MySQL, Oracle PL/SQL
Frameworks & Tools : Spring (Boot, MVC, AOP), Hibernate, JUnit, Spock, AngularJS, REST, Git, Maven/Gradle
Methodologies      : Agile/Scrum, DevOps, TDD, BDD
Earlier-career     : PHP, NodeJS, Android(+NDK), Flex, GWT, EJB3, ANTLR, Hessian, SOAP, Wicket`,

  "experience.log": `<span class="heading">Work Experience</span>

<span class="cyan">Senior Software Engineer</span> — Sky
Jul 2014 - Present (12+ years) | London, UK

  <span class="yellow">PCMS / ATOM Team</span> (c. 2016 - Present)
  PCMS underpins Sky's Single Platform multi-tenant streaming services
  (NOW, SkyShowtime, Peacock).
    - Design/build/operate backend microservices in Java (8 -> 21), Spring Boot
    - Deploy on AWS and Kubernetes, incl. Sky's internal Core Platform cluster
    - VMware-based infra for internal tooling apps
    - CI/CD pipelines with GitHub Actions
    - Apache Kafka for event-driven/streaming integration
    - Test automation strategy (unit/integration/e2e); Python for tooling
    - Aggregate JMS/HTTP/flat-file data into unified JSON APIs for NOW
      apps (mobile/web/box); contributed to AngularJS front end

  <span class="yellow">Infrastructure Team</span> (c. 2015 - 2016)
    - DevOps role improving build/test processes department-wide
    - Introduced Docker, Ansible, CloudFoundry, Sky's VMware VDC service
    - Cut integration test time from ~1hr to 20min
    - Built self-service env spin-up tooling for developers

  <span class="yellow">Better Checker Project</span> (c. 2014 - 2015)
    - sky.com/shop: integrated DSL-availability checker into CMS

  <span class="yellow">Online Shop Project</span> (2014)
    - sky.com/quickbuy: refactored backend to integrate with newest
      customer & portfolio services

<span class="cyan">Technical Lead</span> — Mobile Travel Technologies
Jul 2013 - Jul 2014 | Dublin, Ireland
    - Managed LATAM Airlines mobile app team (iOS/Android): check-in,
      Passbook, flight status, MyTrips, loyalty
    - Owned architecture & coding guidelines; hands-on Java/Node.js
    - Line-managed 6 devs, Scrum Master, customer technical POC
    - Tech: Java, Spring MVC, Node.js, JSON, JBehave, JUnit, Sonar, Android, iOS

<span class="cyan">Senior Developer / Framework Specialist</span> — KBC Global Services
Dec 2012 - Jul 2013 | Budapest, Hungary
    - Migration path from Spring Webflow framework to Wicket framework
    - Built bridging library for incremental migration
    - Tech: Spring Webflow, Spring MVC, Spring AOP, JSP, AGF, Wicket

<span class="cyan">Ramp-Up Dev Team Lead / Scrum Master</span> — EPAM Systems
Mar 2012 - Dec 2012 | Budapest, Hungary
    - Led team building market event-processing simulation
    - Mentored graduate developers (core Java, Agile/Scrum)
    - Tech: Java Core, JUnit, JBehave, ANTLR; mechanical sympathy topics

<span class="heading">Earlier Career</span>
  Chief Developer & Architect, IP Systems Ltd, Budapest (Sep 2009 - Mar 2012)
  Senior Java Developer, Molaris Ltd, Budapest (Apr 2009 - Sep 2009)
  Senior Java Developer, Avis Group BSC, Bracknell UK / Budapest (Jul 2008 - Apr 2009)
  Java Developer, Siemens PSE Hungary, Budapest (May 2007 - Jul 2008)
  Software Engineer / Java Developer, Siemens PSE Hungary, Budapest (Mar 2005 - May 2007)`,

  "education.txt": `<span class="heading">Education & Additional Training</span>
BSc (Hons), Informatics Engineering
University of Kecskemet CM Engineering and Automation, Hungary (1999 - 2003)

Management Skills for Technical Professionals — Beckinridge (2013)
Quality Assurance Manager — Siemens PSE Learning Center (2007)`,

  "strengths.txt": `<span class="heading">Strengths</span>
- Quickly and efficiently masters new methods, technologies and techniques
- Strong interpersonal and communication skills
- Creative, pragmatic problem-solving`,

  "interests.txt": `<span class="heading">Interests</span>
Technology enthusiast with hands-on personal projects spanning home
automation, VR and robotics (Raspberry Pi, speech recognition, VR
development in Unity). Enjoys reading and mentoring.`
};

const DATE_STAMP = "Sep 30 23:43";
const FILE_META = {};
Object.keys(FILES).forEach(f => {
  FILE_META[f] = { size: FILES[f].replace(/<[^>]+>/g, "").length, date: DATE_STAMP };
});
FILE_META["resume.pdf"] = { size: 25227, date: DATE_STAMP, binary: true };
const ALL_FILES = Object.keys(FILE_META);

const output = document.getElementById("output");
const typed = document.getElementById("typed");
const input = document.getElementById("cmdInput");
const screen = document.getElementById("screen");
const themeToggleBtn = document.getElementById("themeToggle");
const pdfLink = document.getElementById("pdfDownload");
const terminalEl = document.getElementById("terminal");
const titlebar = document.getElementById("titlebar");
const minBtn = document.getElementById("minBtn");
const maxBtn = document.getElementById("maxBtn");
const closeBtn = document.getElementById("closeBtn");
const reopenHint = document.getElementById("reopenHint");
const reopenBtn = document.getElementById("reopenBtn");
const snapPreviewEl = document.getElementById("snapPreview");
const mobileGateEl = document.getElementById("mobileGate");
const mobileDownloadBtn = document.getElementById("mobileDownloadBtn");
const mobileContinueBtn = document.getElementById("mobileContinueBtn");
const cursorEl = document.getElementById("cursor");

function println(html = "") {
  output.innerHTML += html + "\n";
}

// ---------- Analytics consent (UK GDPR / PECR) ----------
// Nothing from Google loads, and no analytics event is recorded, unless the visitor accepts.
const GTM_ID = "GTM-MCXNB5CG";
const CONSENT_KEY = "cv-analytics-consent"; // "granted" | "denied" | absent (not chosen yet)
let gtmLoaded = false;

function getConsent() {
  try { return localStorage.getItem(CONSENT_KEY); } catch (e) { return null; }
}
function setConsent(value) {
  try { localStorage.setItem(CONSENT_KEY, value); } catch (e) { /* storage blocked: choice lasts this page view */ }
}
function loadGTM() {
  if (gtmLoaded) return;
  gtmLoaded = true;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtm.js?id=" + GTM_ID;
  document.head.appendChild(s);
}
function clearAnalyticsCookies() {
  document.cookie.split(";")
    .map(c => c.split("=")[0].trim())
    .filter(n => n === "_ga" || n.startsWith("_ga_") || n === "_gid" || n.startsWith("_gcl_"))
    .forEach(n => { document.cookie = `${n}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`; });
}

// Analytics events go to Google Tag Manager's dataLayer, only after consent.
function track(eventName, params = {}) {
  if (getConsent() !== "granted") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: eventName, ...params });
}

function scrollBottom() {
  screen.scrollTop = screen.scrollHeight;
}

function promptLine(cmd) {
  println(`<span class="user">guest</span>@<span class="host">zeratulok</span>:<span class="path">~</span>$ ${escapeHtml(cmd)}`);
}

function escapeHtml(s) {
  return s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

const COMMANDS = {
  help() {
    println(`Available commands:
  <span class="white">ls</span> [-la]            list CV sections (files)
  <span class="white">cat</span> &lt;file&gt;            print a section, e.g. cat about.txt
  <span class="white">download</span>              download resume.pdf
  <span class="white">theme</span> [dark|light]   toggle colour theme
  <span class="white">whoami</span>                who am I
  <span class="white">about</span>                 professional summary  (alias of cat about.txt)
  <span class="white">skills</span>                technical skills
  <span class="white">experience</span>            work history
  <span class="white">education</span>             education & training
  <span class="white">strengths</span>             strengths
  <span class="white">interests</span>             interests
  <span class="white">contact</span>               contact details
  <span class="white">privacy</span>              privacy notice
  <span class="white">cookies</span>               change analytics cookie choice
  <span class="white">clear</span>                 clear the screen
  <span class="white">help</span>                  show this message

Tip: press <span class="white">Tab</span> to autocomplete commands and file names.`);
  },
  ls(arg) {
    const long = /l/.test(arg || "");
    if (!long) {
      println(ALL_FILES.map(f => `<span class="cyan">${f}</span>`).join("  "));
      return;
    }
    println(`total ${ALL_FILES.length}`);
    ALL_FILES.forEach(f => {
      const meta = FILE_META[f];
      const sizeStr = String(meta.size).padStart(6, " ");
      println(`-rw-r--r--  1 spinter  spinter  ${sizeStr}  ${meta.date}  <span class="cyan">${f}</span>`);
    });
  },
  cat(arg) {
    if (!arg) { println(`cat: missing file operand`); return; }
    if (arg === "resume.pdf") {
      println(`<span class="error">cat: resume.pdf: binary file</span> (try: <span class="white">download resume.pdf</span>)`);
      return;
    }
    const key = FILES[arg] ? arg : Object.keys(FILES).find(f => f.startsWith(arg));
    if (key) println(FILES[key]);
    else println(`<span class="error">cat: ${escapeHtml(arg)}: No such file</span>`);
  },
  download(arg) {
    const file = arg || "resume.pdf";
    if (file !== "resume.pdf") {
      println(`<span class="error">download: ${escapeHtml(file)}: no such downloadable file</span>`);
      return;
    }
    track("pdf_download", { source: "terminal" });
    pdfLink.click();
    println(`Downloading <span class="cyan">resume.pdf</span> ... done. Saved as <span class="white">Sandor_Norbert_Pinter_CV.pdf</span>`);
  },
  theme(arg) {
    const t = (arg || "").toLowerCase();
    if (t === "light" || t === "dark") { applyTheme(t); }
    else { toggleTheme(); }
    println(`Theme set to <span class="white">${document.body.classList.contains("light") ? "light" : "dark"}</span>.`);
  },
  whoami() {
    println(`<span class="heading">Sandor Norbert Pinter</span> — Senior Software Engineer
Type <span class="white">help</span> to explore this CV.`);
  },
  about() { COMMANDS.cat("about.txt"); },
  skills() { COMMANDS.cat("skills.txt"); },
  experience() { COMMANDS.cat("experience.log"); },
  education() { COMMANDS.cat("education.txt"); },
  strengths() { COMMANDS.cat("strengths.txt"); },
  interests() { COMMANDS.cat("interests.txt"); },
  contact() { COMMANDS.cat("contact.txt"); },
  privacy() { println(`Privacy notice: <a class="white" href="privacy.html" target="_blank" rel="noopener">privacy.html</a>`); },
  cookies() {
    showCookieBanner();
    println(`Cookie settings opened. Analytics is currently <span class="white">${getConsent() === "granted" ? "on" : "off"}</span>.`);
  },
  clear() { output.innerHTML = ""; },
  sudo() { println(`<span class="error">guest is not in the sudoers file. This incident will be reported.</span>`); }
};

function run(raw) {
  const trimmed = raw.trim();
  promptLine(raw);
  if (!trimmed) { scrollBottom(); return; }
  const [cmd, ...rest] = trimmed.split(/\s+/);
  const handler = COMMANDS[cmd];
  // Log only known command names, never the raw input or arguments.
  track("terminal_command", { command: handler ? cmd : "unknown" });
  if (handler) handler(rest.join(" "));
  else println(`<span class="error">command not found: ${escapeHtml(cmd)}</span>  (try 'help')`);
  scrollBottom();
}

function applyTheme(theme) {
  document.body.classList.toggle("light", theme === "light");
  themeToggleBtn.textContent = theme === "light" ? "switch to dark mode" : "switch to light mode";
  localStorage.setItem("cv-theme", theme);
}
function toggleTheme() {
  applyTheme(document.body.classList.contains("light") ? "dark" : "light");
}
themeToggleBtn.addEventListener("click", toggleTheme);

/* ---------- Window controls: minimize / maximize / close (animated) ---------- */
function playAnim(cls, duration, onDone) {
  terminalEl.classList.add(cls);
  setTimeout(() => {
    terminalEl.classList.remove(cls);
    if (onDone) onDone();
  }, duration);
}

function unminimize() {
  terminalEl.classList.remove("minimized");
  playAnim("anim-restore", 220, () => input.focus());
}
function minimize() {
  playAnim("anim-minimize", 220, () => terminalEl.classList.add("minimized"));
}
function maximize() {
  terminalEl.classList.remove("snapped-left", "snapped-right");
  terminalEl.classList.add("maximized");
  maxBtn.innerHTML = "&#10064;";
  maxBtn.setAttribute("aria-label", "Restore");
  playAnim("anim-pop", 200, scrollBottom);
}
function unmaximize() {
  terminalEl.classList.remove("maximized");
  maxBtn.innerHTML = "&#9633;";
  maxBtn.setAttribute("aria-label", "Maximize");
  playAnim("anim-pop", 200, scrollBottom);
}
function snapLeft() {
  terminalEl.classList.remove("maximized", "snapped-right");
  terminalEl.classList.add("snapped-left");
  maxBtn.innerHTML = "&#9633;";
  maxBtn.setAttribute("aria-label", "Maximize");
  playAnim("anim-pop", 200, scrollBottom);
}
function snapRight() {
  terminalEl.classList.remove("maximized", "snapped-left");
  terminalEl.classList.add("snapped-right");
  maxBtn.innerHTML = "&#9633;";
  maxBtn.setAttribute("aria-label", "Maximize");
  playAnim("anim-pop", 200, scrollBottom);
}
function isSpecialSized() {
  return terminalEl.classList.contains("maximized") ||
    terminalEl.classList.contains("snapped-left") ||
    terminalEl.classList.contains("snapped-right");
}

minBtn.addEventListener("click", () => {
  if (terminalEl.classList.contains("minimized")) unminimize();
  else minimize();
});

maxBtn.addEventListener("click", () => {
  if (terminalEl.classList.contains("maximized")) unmaximize();
  else maximize();
});

closeBtn.addEventListener("click", () => {
  playAnim("anim-close", 200, () => {
    terminalEl.classList.add("hidden");
    reopenHint.classList.add("visible");
  });
});
reopenBtn.addEventListener("click", () => {
  terminalEl.classList.remove("hidden");
  reopenHint.classList.remove("visible");
  playAnim("anim-open", 220, () => input.focus());
});

/* ---------- Double-click/tap the title bar: minimize <-> normal <-> maximized ---------- */
titlebar.addEventListener("dblclick", e => {
  if (e.target.closest("button")) return;
  if (terminalEl.classList.contains("minimized")) unminimize();
  else if (terminalEl.classList.contains("maximized")) unmaximize();
  else maximize();
});

/* ---------- Dragging (mouse + touch via Pointer Events) ---------- */
const EDGE_SNAP_THRESHOLD = 30; // px from a viewport edge that triggers snapping on drop
const UNSNAP_DRAG_THRESHOLD = 6; // px the pointer must move in the "release" direction before un-snapping
let dragging = false;
let dragOffsetX = 0;
let dragOffsetY = 0;
let pendingSpecialRestore = null; // null | "maximized" | "snapped-left" | "snapped-right"
let dragStartX = 0;
let dragStartY = 0;
// Zone we just un-snapped/un-maximized out of. While the cursor is still inside it,
// snap detection for that zone is suppressed — you must fully leave it once before
// it can trigger a (re-)snap again. Prevents the preview flashing back on immediately
// as you drag away from a maximized/snapped edge.
let suppressedSnapZone = null;

function computeSnapZone(x, y) {
  if (y <= EDGE_SNAP_THRESHOLD) return "top";
  if (x <= EDGE_SNAP_THRESHOLD) return "left";
  if (x >= window.innerWidth - EDGE_SNAP_THRESHOLD) return "right";
  return null;
}

// Applies the suppression rule on top of the raw zone lookup, and re-arms the
// suppressed zone once the cursor has moved outside of it.
function activeSnapZone(x, y) {
  const zone = computeSnapZone(x, y);
  if (suppressedSnapZone) {
    if (zone === suppressedSnapZone) return null;
    suppressedSnapZone = null; // cursor left the zone — re-arm it
  }
  return zone;
}

function updateSnapPreview(zone) {
  if (!zone) {
    snapPreviewEl.classList.remove("visible");
    return;
  }
  if (zone === "top") {
    snapPreviewEl.style.top = "0";
    snapPreviewEl.style.left = "0";
    snapPreviewEl.style.width = "100vw";
    snapPreviewEl.style.height = "100vh";
  } else if (zone === "left") {
    snapPreviewEl.style.top = "0";
    snapPreviewEl.style.left = "0";
    snapPreviewEl.style.width = "50vw";
    snapPreviewEl.style.height = "100vh";
  } else if (zone === "right") {
    snapPreviewEl.style.top = "0";
    snapPreviewEl.style.left = "50vw";
    snapPreviewEl.style.width = "50vw";
    snapPreviewEl.style.height = "100vh";
  }
  snapPreviewEl.classList.add("visible");
}

// Detach a maximized/snapped window into a normal floating window, keeping the
// same relative point on the title bar under the cursor (like Windows "picking up" a window).
function beginFloatingDragFrom(e, clickFractionX) {
  terminalEl.classList.remove("maximized", "snapped-left", "snapped-right");
  maxBtn.innerHTML = "&#9633;";
  maxBtn.setAttribute("aria-label", "Maximize");

  const rect = terminalEl.getBoundingClientRect();
  terminalEl.style.position = "fixed";
  terminalEl.style.margin = "0";
  const newLeft = e.clientX - rect.width * clickFractionX;
  const newTop = Math.max(0, e.clientY - 16);
  terminalEl.style.left = newLeft + "px";
  terminalEl.style.top = newTop + "px";
  dragOffsetX = rect.width * clickFractionX;
  dragOffsetY = 16;
}

titlebar.addEventListener("pointerdown", e => {
  if (e.target.closest("button")) return;
  if (terminalEl.classList.contains("minimized")) return;

  suppressedSnapZone = null;

  if (isSpecialSized()) {
    // Don't restore immediately — wait until the user drags in the "release" direction
    // (down for maximized, right for snapped-left, left for snapped-right).
    pendingSpecialRestore = terminalEl.classList.contains("maximized") ? "maximized"
      : terminalEl.classList.contains("snapped-left") ? "snapped-left" : "snapped-right";
    dragStartX = e.clientX;
    dragStartY = e.clientY;
  } else {
    pendingSpecialRestore = null;
    const rect = terminalEl.getBoundingClientRect();
    terminalEl.style.position = "fixed";
    terminalEl.style.margin = "0";
    terminalEl.style.left = rect.left + "px";
    terminalEl.style.top = rect.top + "px";
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
  }

  dragging = true;
  titlebar.classList.add("dragging");
  titlebar.setPointerCapture(e.pointerId);
});

titlebar.addEventListener("pointermove", e => {
  if (!dragging) return;

  if (pendingSpecialRestore) {
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    let shouldRestore = false;
    if (pendingSpecialRestore === "maximized" && dy > UNSNAP_DRAG_THRESHOLD) shouldRestore = true;
    else if (pendingSpecialRestore === "snapped-left" && dx > UNSNAP_DRAG_THRESHOLD) shouldRestore = true;
    else if (pendingSpecialRestore === "snapped-right" && dx < -UNSNAP_DRAG_THRESHOLD) shouldRestore = true;

    if (!shouldRestore) return; // still maximized/snapped visually until threshold is crossed

    const curRect = terminalEl.getBoundingClientRect();
    const clickFractionX = (e.clientX - curRect.left) / curRect.width;
    beginFloatingDragFrom(e, clickFractionX);
    // Suppress the zone we just un-snapped from so it doesn't immediately re-trigger
    // the preview/snap while the cursor is still within it right after crossing the threshold.
    suppressedSnapZone = pendingSpecialRestore === "maximized" ? "top"
      : pendingSpecialRestore === "snapped-left" ? "left" : "right";
    pendingSpecialRestore = null;
    // fall through to normal move handling below, using the freshly computed offsets
  }

  const w = terminalEl.offsetWidth;
  const h = terminalEl.offsetHeight;
  let left = e.clientX - dragOffsetX;
  let top = e.clientY - dragOffsetY;
  left = Math.max(-w + 120, Math.min(left, window.innerWidth - 120));
  top = Math.max(0, Math.min(top, window.innerHeight - 32));
  terminalEl.style.left = left + "px";
  terminalEl.style.top = top + "px";

  updateSnapPreview(activeSnapZone(e.clientX, e.clientY));
});

function stopDragging(e) {
  if (!dragging) return;
  dragging = false;
  titlebar.classList.remove("dragging");
  updateSnapPreview(null);

  if (pendingSpecialRestore) {
    // Threshold was never crossed — leave the window maximized/snapped as-is.
    pendingSpecialRestore = null;
    return;
  }

  if (e && !terminalEl.classList.contains("minimized")) {
    const zone = activeSnapZone(e.clientX, e.clientY);
    if (zone === "top") maximize();
    else if (zone === "left") snapLeft();
    else if (zone === "right") snapRight();
  }
  suppressedSnapZone = null;
}
titlebar.addEventListener("pointerup", stopDragging);
titlebar.addEventListener("pointercancel", stopDragging);

/* ---------- Resizing via corner/edge handles ---------- */
const MIN_W = 360;
const MIN_H = 220;
const RESIZE_CURSORS = {
  n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize",
  ne: "nesw-resize", sw: "nesw-resize", nw: "nwse-resize", se: "nwse-resize"
};

let resizing = false;
let resizeDir = "";
let resizeStartX = 0;
let resizeStartY = 0;
let startRect = null;

function beginResize(e, dir) {
  if (isSpecialSized() || terminalEl.classList.contains("minimized")) return;
  e.preventDefault();
  e.stopPropagation();
  const rect = terminalEl.getBoundingClientRect();
  terminalEl.style.position = "fixed";
  terminalEl.style.margin = "0";
  terminalEl.style.left = rect.left + "px";
  terminalEl.style.top = rect.top + "px";
  terminalEl.style.width = rect.width + "px";
  terminalEl.style.height = rect.height + "px";
  startRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  resizeStartX = e.clientX;
  resizeStartY = e.clientY;
  resizeDir = dir;
  resizing = true;
  document.body.style.cursor = RESIZE_CURSORS[dir];
  e.target.setPointerCapture(e.pointerId);
}

function onResizeMove(e) {
  if (!resizing) return;
  const dx = e.clientX - resizeStartX;
  const dy = e.clientY - resizeStartY;
  let { left, top, width, height } = startRect;
  if (resizeDir.includes("e")) width = Math.max(MIN_W, startRect.width + dx);
  if (resizeDir.includes("s")) height = Math.max(MIN_H, startRect.height + dy);
  if (resizeDir.includes("w")) {
    width = Math.max(MIN_W, startRect.width - dx);
    left = startRect.left + (startRect.width - width);
  }
  if (resizeDir.includes("n")) {
    height = Math.max(MIN_H, startRect.height - dy);
    top = startRect.top + (startRect.height - height);
  }
  terminalEl.style.left = left + "px";
  terminalEl.style.top = top + "px";
  terminalEl.style.width = width + "px";
  terminalEl.style.height = height + "px";
}

function endResize() {
  if (!resizing) return;
  resizing = false;
  resizeDir = "";
  document.body.style.cursor = "";
}

document.querySelectorAll(".resize-handle").forEach(handle => {
  const dir = handle.dataset.dir;
  handle.addEventListener("pointerdown", e => beginResize(e, dir));
  handle.addEventListener("pointermove", onResizeMove);
  handle.addEventListener("pointerup", endResize);
  handle.addEventListener("pointercancel", endResize);
});

function longestCommonPrefix(strs) {
  if (!strs.length) return "";
  let prefix = strs[0];
  for (let i = 1; i < strs.length; i++) {
    while (!strs[i].startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  return prefix;
}

function completeInput() {
  const val = input.value;
  const isFirstToken = !/\s/.test(val.trim()) && !/\s$/.test(val);
  let partial, candidates, replaceStart;
  if (isFirstToken) {
    partial = val;
    candidates = Object.keys(COMMANDS);
    replaceStart = 0;
  } else {
    const lastSpace = val.lastIndexOf(" ");
    partial = val.slice(lastSpace + 1);
    candidates = ALL_FILES;
    replaceStart = lastSpace + 1;
  }
  const matches = candidates.filter(c => c.startsWith(partial)).sort();
  if (matches.length === 0) return;
  if (matches.length === 1) {
    input.value = val.slice(0, replaceStart) + matches[0] + (isFirstToken ? " " : "");
  } else {
    const lcp = longestCommonPrefix(matches);
    if (lcp.length > partial.length) {
      input.value = val.slice(0, replaceStart) + lcp;
    } else {
      println(matches.map(m => `<span class="cyan">${m}</span>`).join("  "));
      scrollBottom();
    }
  }
  typed.textContent = input.value;
}

/* ---------- Command history (Up/Down arrows) ---------- */
const cmdHistory = [];
let historyPos = 0; // 0..cmdHistory.length; === length means "not navigating" (showing the draft)
let historyDraft = "";

function setInputValue(val) {
  input.value = val;
  typed.textContent = val;
  input.setSelectionRange(val.length, val.length);
}

input.addEventListener("keydown", e => {
  if (e.key === "Enter") {
    const val = input.value;
    if (val.trim() && val !== cmdHistory[cmdHistory.length - 1]) cmdHistory.push(val);
    historyPos = cmdHistory.length;
    historyDraft = "";
    input.value = "";
    typed.textContent = "";
    run(val);
  } else if (e.key === "Tab") {
    e.preventDefault();
    completeInput();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (historyPos === 0) return;
    if (historyPos === cmdHistory.length) historyDraft = input.value;
    historyPos--;
    setInputValue(cmdHistory[historyPos]);
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    if (historyPos >= cmdHistory.length) return;
    historyPos++;
    setInputValue(historyPos === cmdHistory.length ? historyDraft : cmdHistory[historyPos]);
  }
});
input.addEventListener("input", () => { typed.textContent = input.value; });
screen.addEventListener("click", () => input.focus());

/* ---------- Cursor blinks only while the input is focused ---------- */
input.addEventListener("focus", () => {
  cursorEl.classList.add("blinking");
  cursorEl.classList.remove("unfocused");
});
input.addEventListener("blur", () => {
  cursorEl.classList.remove("blinking");
  cursorEl.classList.add("unfocused");
});

function boot() {
  applyTheme(localStorage.getItem("cv-theme") || "dark");
  println(`Welcome to <span class="heading">zeratulok's</span> interactive CV terminal.`);
  println(`Loading profile...\n`);
  input.focus();
  ["whoami", "help"].forEach(run);
}
boot();

/* ---------- Cookie banner ---------- */
const cookieBannerEl = document.getElementById("cookieBanner");
function showCookieBanner() {
  cookieBannerEl.classList.add("visible");
}
function hideCookieBanner() {
  cookieBannerEl.classList.remove("visible");
}
document.getElementById("cookieAccept").addEventListener("click", () => {
  setConsent("granted");
  hideCookieBanner();
  loadGTM();
});
document.getElementById("cookieReject").addEventListener("click", () => {
  setConsent("denied");
  hideCookieBanner();
  if (gtmLoaded) {
    // Analytics was already running this page view: remove its cookies and unload it.
    clearAnalyticsCookies();
    location.reload();
  }
});
if (getConsent() === "granted") {
  loadGTM();
} else if (getConsent() !== "denied") {
  showCookieBanner();
}

/* ---------- Mobile gate: the draggable/resizable terminal isn't usable on small touchscreens ---------- */
function isSmallScreen() {
  return window.innerWidth <= 700;
}
function showMobileGate() {
  mobileGateEl.classList.add("visible");
}
function hideMobileGate() {
  mobileGateEl.classList.remove("visible");
  input.focus();
}
if (isSmallScreen() && sessionStorage.getItem("cv-continue-anyway") !== "1") {
  showMobileGate();
}
mobileDownloadBtn.addEventListener("click", () => {
  track("pdf_download", { source: "mobile_gate" });
  pdfLink.click();
});
mobileContinueBtn.addEventListener("click", () => {
  sessionStorage.setItem("cv-continue-anyway", "1");
  hideMobileGate();
});
