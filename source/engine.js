// ===== Simulateur carte TP : traducteur C (sous-ensemble) -> JS, FreeRTOS, ATmega2560 =====
const CYC_TICK = 32000;            // 2 ms à 16 MHz
const F_CPU = 16000000;

// ---------- Préprocesseur + lexer ----------
function stripComments(s) {
  let o = "", i = 0;
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (c === '"' || c === "'") { const q = c; o += c; i++; while (i < s.length && s[i] !== q) { if (s[i] === "\\") { o += s[i++]; } o += s[i++]; } o += s[i] || ""; i++; continue; }
    if (c === "/" && d === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*") { i += 2; while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) { if (s[i] === "\n") o += "\n"; i++; } i += 2; o += " "; continue; }
    o += c; i++;
  }
  return o;
}
class CErr extends Error { constructor(msg, line) { super(msg); this.line = line; } }
const OPS = ["<<=", ">>=", "...", "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="];
function lex(src, line0) {
  const t = []; let i = 0, line = line0 || 1;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") { line++; i++; continue; }
    if (c === " " || c === "\t" || c === "\r" || c === "\f" || c === "\v") { i++; continue; }
    let m;
    const rest = src.slice(i, i + 40);
    if ((m = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+\.\d*|\d+)([uUlLfF]*)/.exec(rest))) {
      const s = m[1]; let v;
      if (/^0[xX]/.test(s)) v = parseInt(s.slice(2), 16);
      else if (/^0[bB]/.test(s)) v = parseInt(s.slice(2), 2);
      else if (/\./.test(s)) v = parseFloat(s);
      else if (s.length > 1 && s[0] === "0") v = parseInt(s, 8);
      else v = parseInt(s, 10);
      t.push({ k: "num", v, big: /[lL]/.test(m[2]) || v > 32767, line }); i += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) { m = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 80)); t.push({ k: "id", v: m[0], line }); i += m[0].length; continue; }
    if (c === '"') { let j = i + 1, s = ""; while (j < src.length && src[j] !== '"') { if (src[j] === "\\") { j++; s += ({ n: "\n", t: "\t", 0: "\0" })[src[j]] ?? src[j]; } else s += src[j]; j++; } t.push({ k: "str", v: s, line }); i = j + 1; continue; }
    if (c === "'") { let j = i + 1, ch = src[j]; if (ch === "\\") { j++; ch = ({ n: "\n", t: "\t", 0: "\0", r: "\r" })[src[j]] ?? src[j]; } t.push({ k: "num", v: ch.charCodeAt(0), line }); i = j + 2; continue; }
    const op = OPS.find(o => src.startsWith(o, i));
    if (op) { t.push({ k: "op", v: op, line }); i += op.length; continue; }
    if ("{}()[];,+-*/%&|^!~<>=?:.#".includes(c)) { t.push({ k: "op", v: c, line }); i++; continue; }
    // guillemets typographiques : erreur typique de copier-coller
    if ("“”‘’".includes(c)) throw new CErr(`caractère « ${c} » : guillemet typographique copié d'un traitement de texte, remplacez-le par " (guillemet droit)`, line);
    throw new CErr(`caractère inattendu « ${c} »`, line);
  }
  return t;
}
function preprocess(src) {
  const lines = stripComments(src).split("\n");
  const macros = {}, out = [], stack = [];
  const active = () => stack.every(x => x);
  lines.forEach((L, n) => {
    const s = L.trim();
    if (s.startsWith("#")) {
      const m = /^#\s*(\w+)\s*(.*)$/.exec(s) || [];
      const d = m[1], arg = (m[2] || "").trim();
      if (d === "ifdef") stack.push(!!macros[arg.split(/\s/)[0]]);
      else if (d === "ifndef") stack.push(!macros[arg.split(/\s/)[0]]);
      else if (d === "if") stack.push(!/^0\b/.test(arg));
      else if (d === "else") stack.push(!stack.pop());
      else if (d === "endif") stack.pop();
      else if (d === "define" && active()) {
        const mm = /^(\w+)(\([^)]*\))?\s*(.*)$/.exec(arg);
        if (!mm) throw new CErr("#define mal écrit", n + 1);
        if (mm[2]) macros[mm[1]] = { params: mm[2].slice(1, -1).split(",").map(x => x.trim()).filter(Boolean), body: lex(mm[3], n + 1) };
        else macros[mm[1]] = { body: lex(mm[3], n + 1) };
      }
      out.push("");
    } else out.push(active() ? L : "");
  });
  let toks = lex(out.join("\n"), 1);
  // expansion des macros
  const expand = (tk, depth) => {
    if (depth > 20) throw new CErr("macro récursive", tk[0] && tk[0].line);
    const r = [];
    for (let i = 0; i < tk.length; i++) {
      const x = tk[i];
      const mac = x.k === "id" && macros[x.v];
      if (!mac) { r.push(x); continue; }
      if (mac.params) {
        if (!(tk[i + 1] && tk[i + 1].v === "(")) { r.push(x); continue; }
        let j = i + 2, lvl = 0, args = [[]];
        for (; j < tk.length; j++) {
          const y = tk[j];
          if (y.v === "(") lvl++;
          if (y.v === ")") { if (lvl === 0) break; lvl--; }
          if (y.v === "," && lvl === 0) { args.push([]); continue; }
          args[args.length - 1].push(y);
        }
        const body = [];
        mac.body.forEach(b => { const k = b.k === "id" ? mac.params.indexOf(b.v) : -1; if (k >= 0) body.push(...args[k]); else body.push(b); });
        r.push(...expand(body.map(b => ({ ...b, line: x.line })), depth + 1)); i = j;
      } else r.push(...expand(mac.body.map(b => ({ ...b, line: x.line })), depth + 1));
    }
    return r;
  };
  return expand(toks, 0);
}

// ---------- Types ----------
const TYPEDEFS = { uint8_t: [8, 0], int8_t: [8, 1], uint16_t: [16, 0], int16_t: [16, 1], uint32_t: [32, 0], int32_t: [32, 1], TickType_t: [32, 0], portTickType: [32, 0],
  BaseType_t: [8, 1], UBaseType_t: [8, 0], TaskHandle_t: ["h"], TimerHandle_t: ["h"], xTaskHandle: ["h"], xTimerHandle: ["h"], bool: [8, 0], boolean: [8, 0], size_t: [16, 0], byte: [8, 0] };
const TKW = new Set(["void", "char", "short", "int", "long", "signed", "unsigned", "float", "double", "const", "volatile", "static", "register", "extern", "inline"]);
const isTypeTok = t => t && t.k === "id" && (TKW.has(t.v) || TYPEDEFS[t.v]);
function wrapName(ty) {
  if (!ty || ty.void || ty.ptr || ty.h || ty.f) return "";
  return "W" + ty.bits + (ty.s ? "s" : "u");
}
const RT = { // fonctions de troncature
  W8u: x => x & 255, W8s: x => (x << 24) >> 24, W16u: x => x & 65535, W16s: x => (x << 16) >> 16, W32u: x => x >>> 0, W32s: x => x | 0,
};

// ---------- Registres et constantes connus ----------
const IO_RE = /^((PORT|DDR|PIN)[A-L]|EICR[AB]|EIMSK|EIFR|SREG|MCUCR|ADMUX|ADCSR[AB]|ADC[LH]?|TCCR\d[ABC]?|TCNT\d|OCR\d[ABC]?|TIMSK\d|TIFR\d|UCSR0[ABC]|UBRR0[HL]?|UDR0|DIDR0)$/;
const CONSTS = { NULL: 0, pdTRUE: 1, pdFALSE: 0, pdPASS: 1, pdFAIL: 0, true: 1, false: 0, portMAX_DELAY: 0xFFFFFFFF, portTICK_PERIOD_MS: 2, portTICK_RATE_MS: 2,
  configTICK_RATE_HZ: 500, configMINIMAL_STACK_SIZE: 85, tskIDLE_PRIORITY: 0, configMAX_PRIORITIES: 4, F_CPU: F_CPU, HIGH: 1, LOW: 0 };
for (const L of "ABCDEFGHJKL") for (let b = 0; b < 8; b++) { CONSTS["P" + L + b] = b; CONSTS["DD" + L + b] = b; CONSTS["PIN" + L + b] = b; CONSTS["PORT" + L + b] = b; }
for (let b = 0; b < 8; b++) { CONSTS["INT" + b] = b; CONSTS["INTF" + b] = b; CONSTS["ISC" + b + "0"] = 2 * (b % 4); CONSTS["ISC" + b + "1"] = 2 * (b % 4) + 1; }
// fonctions API : "g" = peut bloquer (générateur), "p" = immédiate
const API = { sei: "p", cli: "p", _delay_ms: "g", _delay_us: "g", xTaskCreate: "g", vTaskStartScheduler: "g", vTaskDelay: "g", vTaskDelayUntil: "g", xTaskDelayUntil: "g",
  xTaskGetTickCount: "p", xTaskGetTickCountFromISR: "p", vTaskSuspend: "g", vTaskResume: "g", xTaskResumeFromISR: "p", taskYIELD: "g", portYIELD: "g", vTaskDelete: "g",
  taskENTER_CRITICAL: "p", taskEXIT_CRITICAL: "p", portENTER_CRITICAL: "p", portEXIT_CRITICAL: "p", taskDISABLE_INTERRUPTS: "p", taskENABLE_INTERRUPTS: "p",
  vTaskSuspendAll: "p", xTaskResumeAll: "p", xTimerCreate: "p", xTimerStart: "p", xTimerStartFromISR: "p", xTimerStop: "p", xTimerStopFromISR: "p", xTimerReset: "p",
  xTimerResetFromISR: "p", xTimerChangePeriod: "p", xTimerChangePeriodFromISR: "p", pvTimerGetTimerID: "p", xTimerIsTimerActive: "p", pdMS_TO_TICKS: "p",
  vTaskPrioritySet: "g", uxTaskPriorityGet: "p", portYIELD_FROM_ISR: "p", portEND_SWITCHING_ISR: "p", wdt_reset: "p", wdt_disable: "p", abs: "p" };

// ---------- Parseur / générateur de code ----------
function compileC(src) {
  const T = preprocess(src);
  let p = 0;
  const peek = (o = 0) => T[p + o], next = () => T[p++];
  const lineNow = () => (T[p] || T[T.length - 1] || { line: 1 }).line;
  const err = (m, l) => { throw new CErr(m, l ?? lineNow()); };
  const is = v => T[p] && T[p].v === v && T[p].k !== "str";
  const expect = v => { if (!is(v)) { if ((v === ";" || v === ")") && T[p - 1]) err(`il manque « ${v} » à la fin de la ligne ${T[p - 1].line}`, T[p - 1].line); err(`« ${v} » attendu${T[p] ? ` avant « ${T[p].v} »` : " (fin du fichier)"}`); } return next(); };
  const globals = {}, funcs = {}, isrs = {};
  let scopes = [];
  const lookupLocal = n => { for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i][n]) return scopes[i][n]; return null; };
  let protos = {};

  function parseType() {
    let bits = 16, s = 1, sawInt = false, isVoid = false, f = false, h = false, cnst = false, td = null;
    while (isTypeTok(peek())) {
      const v = next().v;
      if (TYPEDEFS[v]) { td = TYPEDEFS[v]; continue; }
      if (v === "unsigned") s = 0; else if (v === "signed") s = 1; else if (v === "char") { bits = 8; } else if (v === "short") bits = 16;
      else if (v === "long") bits = 32; else if (v === "int") sawInt = true; else if (v === "void") isVoid = true; else if (v === "float" || v === "double") f = true;
      else if (v === "const") cnst = true;
    }
    if (td) { if (td[0] === "h") h = true; else { bits = td[0]; s = td[1]; } }
    let ptr = false; while (is("*")) { next(); ptr = true; while (is("const") || is("volatile")) next(); }
    return { bits, s, void: isVoid && !ptr, f, h, ptr, c: cnst };
  }
  // --- expressions : renvoie {c: code, lv?: {...}, t: type}
  const INT = { bits: 16, s: 1 };
  function rd(e) { return e.c; }
  function W(ty, code) { const w = wrapName(ty); return w ? `${w}(${code})` : `(${code})`; }
  function assign(lv, valCode, line) {
    if (!lv) err("on ne peut pas affecter une valeur à cette expression", line);
    if (lv.cst) err(`« ${lv.name} » est déclaré const : on ne peut pas le modifier`, line);
    if (lv.kind === "var") return `(${lv.ref}=${W(lv.t, valCode)})`;
    if (lv.kind === "arr") return `AW(${lv.base},${lv.idx},${W(lv.t, valCode)},${JSON.stringify(lv.name)},${line})`;
    if (lv.kind === "io") return `IOW(${JSON.stringify(lv.name)},${valCode})`;
  }
  function primary() {
    const t = next();
    if (!t) err("expression incomplète");
    if (t.k === "num") return { c: String(t.v), t: t.big ? { bits: 32, s: 1 } : INT };
    if (t.k === "str") return { c: JSON.stringify(t.v), t: { ptr: true } };
    if (t.v === "(") { const e = expr(); expect(")"); return e; }
    if (t.k === "id") {
      const n = t.v;
      if (n === "asm" || n === "__asm__" || n === "__asm") {
        while (is("volatile") || is("__volatile__")) next();
        expect("("); while (!is(")")) next(); expect(")"); return { c: "(K.c+=1,0)", t: INT };
      }
      if (n === "sizeof") {
        expect("(");
        if (isTypeTok(peek())) { const ty = parseType(); expect(")"); return { c: String(ty.f ? 4 : ty.h || ty.ptr ? 2 : ty.bits / 8), t: INT }; }
        const id = next(); expect(")");
        const v = lookupLocal(id.v) || globals[id.v];
        if (!v) err(`sizeof : « ${id.v} » inconnu`, id.line);
        const b = v.t.f ? 4 : v.t.h || v.t.ptr ? 2 : v.t.bits / 8;
        return { c: String(v.arr ? v.arr * b : b), t: INT };
      }
      if (is("(")) { // appel de fonction
        next(); const args = [];
        if (!is(")")) { do { args.push(assignExpr().c); } while (is(",") && next()); }
        expect(")");
        if (funcs[n] || protos[n]) return { c: `(yield* U.${n}(${args.join(",")}))`, t: (funcs[n] || protos[n]).ret };
        if (API[n]) return { c: API[n] === "g" ? `(yield* A.${n}(${args.join(",")}))` : `A.${n}(${args.join(",")})`, t: { bits: 32, s: 0 } };
        if (n === "ISR") err("ISR(...) doit être écrit en dehors de toute fonction, comme une fonction", t.line);
        err(`fonction inconnue « ${n} » (faute de frappe, ou fonction non simulée)`, t.line);
      }
      const loc = lookupLocal(n);
      if (loc) return arrOrVar(loc, `L_${n}`, n, t.line);
      if (globals[n]) return arrOrVar(globals[n], `G.${n}`, n, t.line);
      if (funcs[n] || protos[n]) return { c: `U.${n}`, t: { ptr: true }, fn: n };
      if (IO_RE.test(n)) return { c: `IOR(${JSON.stringify(n)})`, t: { bits: 8, s: 0 }, lv: { kind: "io", name: n } };
      if (n in CONSTS) return { c: String(CONSTS[n]), t: INT };
      if (/_vect$/.test(n)) err(`« ${n} » ne s'utilise que dans ISR(${n})`, t.line);
      err(`« ${n} » n'est pas déclaré (variable inconnue ou faute de frappe)`, t.line);
    }
    err(`« ${t.v} » inattendu`, t.line);
  }
  function arrOrVar(v, ref, name, line) {
    if (v.arr) {
      if (is("[")) { next(); const i = expr(); expect("]"); const lv = { kind: "arr", base: ref, idx: i.c, name, t: v.t, cst: v.t.c }; return { c: `AR(${ref},${i.c},${JSON.stringify(name)},${line})`, t: v.t, lv }; }
      return { c: ref, t: { ptr: true }, arrName: name };
    }
    return { c: ref, t: v.t, lv: { kind: "var", ref, t: v.t, name, cst: v.t.c } };
  }
  function postfix() {
    let e = primary();
    for (;;) {
      if (is("++") || is("--")) {
        const op = next().v, l = peek(-1).line; const lv = e.lv;
        const nv = assign(lv, `${e.c}${op === "++" ? "+" : "-"}1`, l);
        e = { c: `(${nv},${W(lv.t, `${e.c}${op === "++" ? "-" : "+"}1`)})`, t: e.t };
      } else if (is("[")) err("tableau à plusieurs dimensions non simulé");
      else break;
    }
    return e;
  }
  function unary() {
    const t = peek();
    if (t && t.k === "op") {
      if (t.v === "++" || t.v === "--") { next(); const e = unary(); return { c: assign(e.lv, `${e.c}${t.v === "++" ? "+" : "-"}1`, t.line), t: e.t }; }
      if (t.v === "-") { next(); const e = unary(); return { c: `(-${e.c})`, t: e.t }; }
      if (t.v === "+") { next(); return unary(); }
      if (t.v === "!") { next(); const e = unary(); return { c: `(+!${e.c})`, t: INT }; }
      if (t.v === "~") { next(); const e = unary(); return { c: `(~${e.c})`, t: e.t }; }
      if (t.v === "*") err("les pointeurs (*p) ne sont pas simulés", t.line);
      if (t.v === "&") {
        next(); const e = unary();
        if (e.fn) return e;
        if (!e.lv || e.lv.kind !== "var") err("& n'est simulé que sur une variable simple (ex : &dernierReveil)", t.line);
        return { c: `{g:()=>${e.lv.ref},s:(v)=>{${e.lv.ref}=${W(e.lv.t, "v")}}}`, t: { ptr: true } };
      }
      if (t.v === "(" && isTypeTok(peek(1))) {
        next(); const ty = parseType(); expect(")"); const e = unary();
        if (ty.void) return { c: `(${e.c},0)`, t: INT };
        return { c: W(ty, e.c), t: ty };
      }
    }
    return postfix();
  }
  const BIN = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
  function bin(level) {
    if (level >= BIN.length) return unary();
    let l = bin(level + 1);
    while (T[p] && T[p].k === "op" && BIN[level].includes(T[p].v)) {
      const op = next().v, line = peek(-1).line; const r = bin(level + 1);
      let c;
      if (op === "/") c = `IDIV(${l.c},${r.c},${line})`;
      else if (op === "%") c = `IMOD(${l.c},${r.c},${line})`;
      else if (["==", "!=", "<", ">", "<=", ">="].includes(op)) c = `(+(${l.c}${op === "==" ? "===" : op === "!=" ? "!==" : op}${r.c}))`;
      else if (op === "&&" || op === "||") c = `(+!!(${l.c}${op}${r.c}))`;
      else c = `(${l.c}${op}${r.c})`;
      l = { c, t: { bits: Math.max(l.t.bits || 16, r.t.bits || 16, 16), s: 1 } };
    }
    return l;
  }
  function cond() {
    const c = bin(0);
    if (is("?")) { next(); const a = assignExpr(); expect(":"); const b = cond(); return { c: `(${c.c}?${a.c}:${b.c})`, t: a.t }; }
    return c;
  }
  const ASG = { "=": "", "+=": "+", "-=": "-", "*=": "*", "/=": "/", "%=": "%", "&=": "&", "|=": "|", "^=": "^", "<<=": "<<", ">>=": ">>" };
  function assignExpr() {
    const l = cond();
    if (T[p] && T[p].k === "op" && T[p].v in ASG) {
      const op = next().v, line = peek(-1).line; const r = assignExpr();
      if (!l.lv) err("on ne peut pas affecter une valeur à cette expression", line);
      let v = r.c;
      if (op !== "=") { const o = ASG[op]; v = o === "/" ? `IDIV(${l.c},${r.c},${line})` : o === "%" ? `IMOD(${l.c},${r.c},${line})` : `(${l.c}${o}${r.c})`; }
      return { c: assign(l.lv, v, line), t: l.t };
    }
    return l;
  }
  function expr() { let e = assignExpr(); while (is(",")) { next(); const r = assignExpr(); e = { c: `(${e.c},${r.c})`, t: r.t }; } return e; }

  // --- déclarations
  function declarators(ty, isGlobal, line) {
    const out = [];
    do {
      while (is("*")) { next(); ty = { ...ty, ptr: true }; }
      const id = next(); if (!id || id.k !== "id") err("nom de variable attendu", line);
      let arr = 0, init = null;
      if (is("[")) { next(); arr = is("]") ? -1 : Number(cExpr(expr().c)); expect("]"); }
      if (is("=")) {
        next();
        if (is("{")) { next(); const vals = []; if (!is("}")) { do { if (is("}")) break; vals.push(assignExpr().c); } while (is(",") && next()); } expect("}"); if (arr === -1) arr = vals.length; init = { list: vals }; }
        else if (T[p] && T[p].k === "str" && arr) { init = { list: [...next().v].map(c => c.charCodeAt(0)).concat([0]) }; if (arr === -1) arr = init.list.length; }
        else init = { e: assignExpr().c };
      }
      if (arr === -1) err("taille du tableau manquante", id.line);
      const v = { t: ty, arr };
      if (isGlobal) { if (globals[id.v] || funcs[id.v]) err(`« ${id.v} » est déjà déclaré`, id.line); globals[id.v] = v; }
      else { if (scopes[scopes.length - 1][id.v]) err(`« ${id.v} » est déjà déclaré dans ce bloc`, id.line); scopes[scopes.length - 1][id.v] = v; }
      const ref = isGlobal ? `G.${id.v}` : `L_${id.v}`;
      let c;
      if (arr) { const list = init && init.list ? init.list : []; if (list.length > arr) err(`trop de valeurs pour le tableau « ${id.v} »[${arr}]`, id.line); c = `${ref}=[${Array.from({ length: arr }, (_, i) => list[i] !== undefined ? W(ty, list[i]) : 0).join(",")}];`; }
      else c = `${ref}=${init ? W(ty, init.e) : "0"};`;
      out.push(isGlobal ? c : "let " + c);
    } while (is(",") && next());
    expect(";");
    return out.join("");
  }
  function cExpr(code) { try { return Function("IDIV", "IMOD", "W8u", "W8s", "W16u", "W16s", "W32u", "W32s", `return (${code})`)((a, b) => Math.trunc(a / b), (a, b) => a % b, RT.W8u, RT.W8s, RT.W16u, RT.W16s, RT.W32u, RT.W32s); } catch (e) { err("la taille d'un tableau doit être une constante"); } }

  // --- instructions
  const COST = "K.c+=2;if(K.c>=K.lim)yield;", LCOST = "K.c+=4;if(K.c>=K.lim)yield;";
  function block() {
    expect("{"); scopes.push({}); let c = "";
    while (!is("}")) { if (!T[p]) err("« } » manquante à la fin d'un bloc"); c += stmt(); }
    next(); scopes.pop(); return `{${c}}`;
  }
  function stmt() {
    const t = peek(), line = t.line;
    if (t.v === "{" ) return block();
    if (t.v === ";") { next(); return COST; }
    if (isTypeTok(t)) { const ty = parseType(); if (ty.void && !ty.ptr) err("une variable ne peut pas être de type void", line); return COST + declarators(ty, false, line); }
    if (t.k === "id") {
      switch (t.v) {
        case "if": { next(); expect("("); const c = expr().c; expect(")"); const a = stmt(); let b = ""; if (is("else")) { next(); b = "else " + wrapS(stmt()); } return `${COST}if(${c})${wrapS(a)}${b}`; }
        case "while": { next(); expect("("); const c = expr().c; expect(")"); return `while(${c}){${LCOST}${stmt()}}`; }
        case "do": { next(); const s = stmt(); if (!is("while")) err("« while » attendu après do { ... }"); next(); expect("("); const c = expr().c; expect(")"); expect(";"); return `do{${LCOST}${s}}while(${c});`; }
        case "for": {
          next(); expect("("); scopes.push({}); let init = "";
          if (isTypeTok(peek())) { const ty = parseType(); init = declarators(ty, false, line); } else { if (!is(";")) init = expr().c; expect(";"); init += ";"; }
          const c = is(";") ? "1" : expr().c; expect(";"); const inc = is(")") ? "" : expr().c; expect(")");
          const body = stmt(); scopes.pop();
          return `{${init.startsWith("let") ? init : init}for(;${c};${inc}){${LCOST}${body}}}`;
        }
        case "return": { next(); if (is(";")) { next(); return "return;"; } const e = expr().c; expect(";"); return `return ${e};`; }
        case "break": next(); expect(";"); return "break;";
        case "continue": next(); expect(";"); return "continue;";
        case "switch": {
          next(); expect("("); const c = expr().c; expect(")"); expect("{"); scopes.push({}); let body = "";
          while (!is("}")) {
            if (is("case")) { next(); const v = cond().c; expect(":"); body += `case ${v}:`; }
            else if (is("default")) { next(); expect(":"); body += "default:"; }
            else body += stmt();
          }
          next(); scopes.pop(); return `${COST}switch(${c}){${body}}`;
        }
        case "goto": err("goto n'est pas simulé", line);
      }
    }
    const e = expr(); expect(";"); return `${COST}${e.c};`;
  }
  const wrapS = s => (s.startsWith("{") ? s : `{${s}}`);

  // --- niveau global
  let initCode = "", fnCode = "";
  while (p < T.length) {
    const t = peek();
    if (t.v === ";") { next(); continue; }
    if (t.v === "ISR") {
      next(); expect("("); const v = next(); while (!is(")")) next(); expect(")");
      const m = /^INT(\d)_vect$/.exec(v.v);
      if (!m) err(`ISR(${v.v}) : seules INT0_vect à INT7_vect sont simulées`, v.line);
      scopes = [{}]; const b = block(); scopes = [];
      if (isrs[m[1]]) err(`ISR(${v.v}) écrite deux fois`, v.line);
      isrs[m[1]] = true; fnCode += `ISRS[${m[1]}]=function*(){${b}};`; continue;
    }
    if (t.v === "typedef" || t.v === "struct" || t.v === "enum") err(`« ${t.v} » n'est pas simulé`, t.line);
    if (!isTypeTok(t)) err(`déclaration attendue, « ${t.v} » trouvé (instruction en dehors d'une fonction ?)`, t.line);
    const line = t.line; const ty = parseType();
    if (peek() && peek().k === "id" && peek(1) && peek(1).v === "(") {
      const name = next().v; next(); const params = [];
      if (!is(")")) {
        if (is("void") && peek(1).v === ")") next();
        else do { const pt = parseType(); const pn = peek().k === "id" ? next().v : "_p" + params.length; while (is("[")) { next(); while (!is("]")) next(); next(); pt.ptr = true; } params.push({ n: pn, t: pt }); } while (is(",") && next());
      }
      expect(")");
      if (is(";")) { next(); protos[name] = { ret: ty }; continue; }
      if (funcs[name]) err(`fonction « ${name} » écrite deux fois`, line);
      funcs[name] = { ret: ty, params };
      scopes = [{}]; params.forEach(q => scopes[0][q.n] = { t: q.t, arr: 0 });
      const b = block(); scopes = [];
      fnCode += `U.${name}=function*(${params.map(q => "L_" + q.n).join(",")}){${b}};`;
      continue;
    }
    initCode += declarators(ty, true, line);
  }
  for (const n in protos) if (!funcs[n]) err(`la fonction « ${n} » est déclarée mais jamais écrite`);
  if (!funcs.main) err("il manque la fonction main()");
  return { code: fnCode, init: initCode, isrs, funcs: Object.keys(funcs) };
}

// ---------- Machine : carte + FreeRTOS ----------
function createMachine(opts) {
  const K = { c: 0, lim: 0 };
  const G = {}, U = {}, ISRS = {};
  const io = {}; for (const L of "ABCDEFGHJKL") { io["PORT" + L] = 0; io["DDR" + L] = 0; }
  io.EICRA = 0; io.EICRB = 0; io.EIMSK = 0; io.EIFR = 0;
  const M = { K, G, U, ISRS, io, log: [], warned: new Set(), err: null, halted: false, preempt: true, slice: true, bounce: false,
    keys: new Set(), btn: [1, 1], acc: new Float64Array(32), accT: 0, lastC: 0, events: [] };
  const S = M.S = { started: false, tasks: [], ready: [[], [], [], [], [], []], delayed: [], cur: null, main: null, tick: 0, nextTick: CYC_TICK, Ien: false, crit: 0, inISR: false, tickPend: false, timers: [], idleC: 0 };
  const SW = { sw: 1 }, START = { start: 1 };
  const warn = (k, m) => { if (!M.warned.has(k)) { M.warned.add(k); M.log.push({ type: "warn", msg: m, t: K.c }); } };
  const fail = (m, line) => { if (!M.err) { M.err = { msg: m, line }; M.log.push({ type: "err", msg: m + (line ? ` (ligne ${line})` : ""), t: K.c }); } };
  const Ieff = () => S.Ien && S.crit === 0 && !S.inISR;

  // --- affichage : intègre le temps d'allumage
  function flush() {
    const dt = K.c - M.lastC; if (dt <= 0) { M.lastC = K.c; return; }
    const a = io.PORTA & io.DDRA, c = io.PORTC & io.DDRC;
    if (a) {
      if (c & 0x80) for (let s = 0; s < 8; s++) if (a >> s & 1) M.acc[s] += dt;
      if (c & 0x40) for (let s = 0; s < 8; s++) if (a >> s & 1) M.acc[8 + s] += dt;
      if (c & 0x20) for (let s = 0; s < 8; s++) if (a >> s & 1) M.acc[16 + s] += dt;
      if (c & 0x10) for (let s = 0; s < 8; s++) if (a >> s & 1) M.acc[24 + s] += dt;
    }
    M.accT += dt; M.lastC = K.c;
  }
  M.frame = () => { flush(); const T = M.accT || 1; const out = Array.from(M.acc, v => v / T); M.acc.fill(0); M.accT = 0; return out; };
  // --- lecture des broches
  const KEYS = { "1": 0x88, "2": 0x48, "3": 0x28, A: 0x18, "4": 0x84, "5": 0x44, "6": 0x24, B: 0x14, "7": 0x82, "8": 0x42, "9": 0x22, C: 0x12, "*": 0x81, "0": 0x41, "#": 0x21, D: 0x11 };
  M.KEYS = KEYS;
  function pin(L) {
    const out = io["PORT" + L] & io["DDR" + L];
    if (L === "C") { let rows = 0; const col = out & 0xF0; for (const k of M.keys) { const c = KEYS[k]; if (col & c & 0xF0) rows |= c & 0x0F; } return (out & 0xF0) | (rows & ~io.DDRC & 0x0F) | (out & 0x0F); }
    if (L === "D") { let v = out & ~3; for (const b of [0, 1]) if (!(io.DDRD >> b & 1)) v |= M.btn[b] << b; else v |= out & (1 << b); return v & 255; }
    return out;
  }
  const IOR = n => { if (n.startsWith("PIN")) return pin(n[3]); return io[n] ?? 0; };
  const IOW = (n, v) => {
    v &= 255;
    if (n === "PORTA" || n === "PORTC" || n === "DDRA" || n === "DDRC") flush();
    if (n === "EIFR") { io.EIFR &= ~v; return v; }
    if (n.startsWith("PIN")) { const L = n[3]; io["PORT" + L] ^= v; return v; } // écrire PINx inverse PORTx
    if (n === "EICRA" && io.EIMSK) warn("eicra", "EICRA modifié alors qu'une interruption est déjà activée dans EIMSK : réglez EICRA avant EIMSK.");
    if (n === "DDRD" || n === "PORTD") { const o = [lvlEff(0), lvlEff(1)]; io[n] = v; edge(0, o[0], lvlEff(0)); edge(1, o[1], lvlEff(1)); return v; }
    io[n] = v; return v;
  };
  // --- boutons et interruptions
  // niveau réel de la broche INTb : en sortie, c'est PORTD qui l'impose (le bouton n'y change rien)
  const lvlEff = b => (io.DDRD >> b & 1) ? (io.PORTD >> b & 1) : M.btn[b];
  function edge(b, old, lvl) {
    if (old === lvl) return;
    const mode = (io.EICRA >> (2 * b)) & 3;
    if (mode === 1 || (mode === 2 && old === 1 && lvl === 0) || (mode === 3 && old === 0 && lvl === 1)) io.EIFR |= 1 << b;
  }
  function setBtn(b, lvl) {
    const old = lvlEff(b); M.btn[b] = lvl; edge(b, old, lvlEff(b));
    if ((io.DDRD >> b & 1) && lvl === 0) warn("out" + b, `Le bouton INT${b} est appuyé alors que PD${b} est en SORTIE (bit ${b} de DDRD à 1) : l'appui n'est pas vu, et sur la vraie carte cela peut provoquer un court-circuit. Mettez ce bit de DDRD à 0.`);
  }
  M.press = (b, down) => {
    const lvl = down ? 0 : 1, t = K.c;
    if (M.bounce) { const seq = down ? [[0, 0], [0.25, 1], [0.5, 0], [0.9, 1], [1.4, 0]] : [[0, 1], [0.3, 0], [0.7, 1]]; seq.forEach(([ms, l]) => M.events.push({ c: t + ms * 16000, fn: () => setBtn(b, l) })); M.events.sort((x, y) => x.c - y.c); }
    else M.events.push({ c: t, fn: () => setBtn(b, lvl) });
  };
  function pendingInt() {
    for (const b of [0, 1]) {
      if (!(io.EIMSK >> b & 1)) continue;
      const mode = (io.EICRA >> (2 * b)) & 3;
      if (mode === 0 && lvlEff(b) === 0) return b;
      if (io.EIFR >> b & 1) return b;
    }
    return -1;
  }
  function runCtx(gen, what) { // exécution jusqu'au bout (ISR, rappel de timer)
    const save = K.lim; K.lim = K.c + 2 * F_CPU;
    for (;;) {
      const r = gen.next();
      if (r.done) break;
      if (r.value === SW || r.value === START) { fail(`${what} : appel d'une fonction qui attend ou change de tâche (interdit ici)`); break; }
      if (K.c >= K.lim) { fail(`${what} dure plus de 2 s : boucle infinie dans ${what} ?`); break; }
    }
    K.lim = save;
  }
  function runISR(b) {
    io.EIFR &= ~(1 << b);
    if (!ISRS[b]) { warn("noisr" + b, `INT${b} est activée (EIMSK) mais ISR(INT${b}_vect) n'existe pas : sur la vraie carte, cela redémarre le programme.`); io.EIMSK &= ~(1 << b); return; }
    K.c += 20; S.inISR = true;
    runCtx(ISRS[b](), `ISR(INT${b}_vect)`);
    S.inISR = false; K.c += 20;
  }
  // --- ordonnanceur
  const task = h => S.tasks.find(x => x.id === h);
  function makeReady(t, front) { t.state = "prête"; const q = S.ready[t.prio]; if (!q.includes(t)) front ? q.unshift(t) : q.push(t); }
  function unlist(t) { for (const q of S.ready) { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); } const i = S.delayed.indexOf(t); if (i >= 0) S.delayed.splice(i, 1); }
  function pick() { for (let pr = 5; pr >= 0; pr--) if (S.ready[pr].length) { const t = S.ready[pr].shift(); t.state = "exécution"; return t; } return null; }
  function hiReady() { for (let pr = 5; pr >= 0; pr--) if (S.ready[pr].length) return pr; return -1; }
  function doTick() {
    S.tick++;
    for (const t of S.delayed.slice()) if (t.wake <= S.tick) { unlist(t); makeReady(t); }
    for (const tm of S.timers) if (tm.active && tm.exp <= S.tick) {
      if (tm.auto) tm.exp += tm.period; else tm.active = false;
      if (tm.cb) { const sv = S.cur; runCtx(tm.cb(tm.h), `le rappel du timer « ${tm.name} »`); S.cur = sv; }
    }
    const cur = S.cur;
    if (!cur) return;
    if (M.preempt) {
      const hp = hiReady();
      if (hp > cur.prio) { makeReady(cur, true); S.cur = null; }
      else if (M.slice && hp === cur.prio) { makeReady(cur); S.cur = null; }
    }
  }
  const curTask = () => S.cur;
  const needTask = n => { if (S.inISR) { fail(`${n} est interdite dans une procédure d'interruption (utilisez une fonction ...FromISR)`); return false; } if (!S.started) { fail(`${n} est appelée avant vTaskStartScheduler()`); return false; } return true; };
  const A = M.A = {
    sei() { S.Ien = true; return 0; }, cli() { S.Ien = false; return 0; },
    *_delay_ms(ms) { const end = K.c + ms * 16000; while (K.c < end) { if (K.lim > K.c) K.c = Math.min(end, K.lim); if (K.c < end) yield; } return 0; },
    *_delay_us(us) { const end = K.c + us * 16; while (K.c < end) { if (K.lim > K.c) K.c = Math.min(end, K.lim); if (K.c < end) yield; } return 0; },
    *xTaskCreate(fn, name, st, par, prio, href) {
      if (typeof fn !== "function") { fail("xTaskCreate : le premier paramètre doit être le nom d'une fonction"); return 0; }
      prio = Math.max(0, Math.min(5, prio | 0));
      const t = { id: S.tasks.length + 1, name: String(name), prio, gen: fn(par), state: "prête", wake: 0, run: 0 };
      S.tasks.push(t); makeReady(t); if (href && href.s) href.s(t.id);
      if (S.started && M.preempt && S.cur && prio > S.cur.prio) { makeReady(S.cur, true); S.cur = null; yield SW; }
      return 1;
    },
    *vTaskStartScheduler() { if (S.inISR) return fail("vTaskStartScheduler dans une ISR"); yield START; return 0; },
    *vTaskDelay(n) { if (!needTask("vTaskDelay")) return; n = n >>> 0; const t = S.cur; if (n === 0) { makeReady(t); S.cur = null; yield SW; return; } t.state = "bloquée"; t.wake = S.tick + n; S.delayed.push(t); S.cur = null; yield SW; },
    *vTaskDelayUntil(ref, inc) {
      if (!needTask("vTaskDelayUntil")) return;
      if (!ref || !ref.g) { fail("vTaskDelayUntil : le premier paramètre doit être &variable (avec le &)"); return; }
      const wake = ref.g() + (inc >>> 0); ref.s(wake);
      if (wake > S.tick) { const t = S.cur; t.state = "bloquée"; t.wake = wake; S.delayed.push(t); S.cur = null; yield SW; }
      return 0;
    },
    *xTaskDelayUntil(ref, inc) { yield* A.vTaskDelayUntil(ref, inc); return 1; },
    xTaskGetTickCount() { return S.tick >>> 0; }, xTaskGetTickCountFromISR() { return S.tick >>> 0; },
    *vTaskSuspend(h) {
      if (S.inISR) { fail("vTaskSuspend est interdite dans une ISR (pas de version FromISR)"); return; }
      const t = h ? task(h) : S.cur; if (!t) { fail(h ? "vTaskSuspend : handle de tâche invalide (handle pas rempli par xTaskCreate ?)" : "vTaskSuspend(NULL) avant vTaskStartScheduler"); return; }
      if (t === S.cur) { t.state = "suspendue"; S.cur = null; yield SW; } else { unlist(t); t.state = "suspendue"; }
    },
    *vTaskResume(h) {
      if (S.inISR) { fail("vTaskResume dans une ISR : utilisez xTaskResumeFromISR"); return; }
      const t = task(h); if (!t) { fail("vTaskResume : handle de tâche invalide"); return; }
      if (t.state !== "suspendue") return;
      makeReady(t); if (S.started && M.preempt && S.cur && t.prio > S.cur.prio) { makeReady(S.cur, true); S.cur = null; yield SW; }
    },
    xTaskResumeFromISR(h) { const t = task(h); if (!t) { fail("xTaskResumeFromISR : handle de tâche invalide"); return 0; } if (t.state !== "suspendue") return 0; makeReady(t); return S.cur && t.prio > S.cur.prio ? 1 : 0; },
    *taskYIELD() { if (!needTask("taskYIELD")) return; makeReady(S.cur); S.cur = null; yield SW; },
    *portYIELD() { yield* A.taskYIELD(); },
    *vTaskDelete(h) { const t = h ? task(h) : S.cur; if (!t) return; unlist(t); t.state = "supprimée"; if (t === S.cur) { S.cur = null; yield SW; } },
    *vTaskPrioritySet(h, pr) { const t = h ? task(h) : S.cur; if (!t) return; const wasReady = S.ready[t.prio].includes(t); if (wasReady) unlist(t); t.prio = Math.max(0, Math.min(5, pr)); if (wasReady) makeReady(t); if (M.preempt && S.cur && hiReady() > S.cur.prio) { makeReady(S.cur, true); S.cur = null; yield SW; } },
    uxTaskPriorityGet(h) { const t = h ? task(h) : S.cur; return t ? t.prio : 0; },
    taskENTER_CRITICAL() { S.crit++; return 0; }, taskEXIT_CRITICAL() { if (S.crit > 0) S.crit--; return 0; },
    portENTER_CRITICAL() { S.crit++; return 0; }, portEXIT_CRITICAL() { if (S.crit > 0) S.crit--; return 0; },
    taskDISABLE_INTERRUPTS() { S.Ien = false; return 0; }, taskENABLE_INTERRUPTS() { S.Ien = true; return 0; },
    vTaskSuspendAll() { S.crit++; return 0; }, xTaskResumeAll() { if (S.crit > 0) S.crit--; return 0; },
    xTimerCreate(name, period, auto, id, cb) { const tm = { h: 1000 + S.timers.length, name: String(name), period: period >>> 0, auto: !!auto, id, cb, active: false, exp: 0 }; if (typeof cb !== "function") fail("xTimerCreate : le dernier paramètre doit être le nom de la fonction de rappel"); S.timers.push(tm); return tm.h; },
    xTimerStart(h) { const tm = S.timers.find(x => x.h === h); if (!tm) { fail("xTimerStart : timer invalide (xTimerCreate pas appelé ?)"); return 0; } tm.active = true; tm.exp = S.tick + tm.period; return 1; },
    xTimerStartFromISR(h) { return A.xTimerStart(h); }, xTimerReset(h) { return A.xTimerStart(h); }, xTimerResetFromISR(h) { return A.xTimerStart(h); },
    xTimerStop(h) { const tm = S.timers.find(x => x.h === h); if (tm) tm.active = false; return 1; }, xTimerStopFromISR(h) { return A.xTimerStop(h); },
    xTimerChangePeriod(h, p) { const tm = S.timers.find(x => x.h === h); if (tm) { tm.period = p >>> 0; tm.active = true; tm.exp = S.tick + tm.period; } return 1; },
    xTimerChangePeriodFromISR(h, p) { return A.xTimerChangePeriod(h, p); },
    pvTimerGetTimerID(h) { const tm = S.timers.find(x => x.h === h); return tm ? tm.id : 0; }, xTimerIsTimerActive(h) { const tm = S.timers.find(x => x.h === h); return tm && tm.active ? 1 : 0; },
    pdMS_TO_TICKS(ms) { return Math.trunc(ms * 500 / 1000); },
    portYIELD_FROM_ISR() { return 0; }, portEND_SWITCHING_ISR() { return 0; }, wdt_reset() { return 0; }, wdt_disable() { return 0; }, abs(x) { return Math.abs(x); },
  };
  const AR = (arr, i, name, line) => { if (i < 0 || i >= arr.length || i !== Math.floor(i)) { warn("ar" + name + line, `ligne ${line} : ${name}[${i}] est en dehors du tableau (cases 0 à ${arr.length - 1}) : la carte lit une valeur au hasard.`); return (i * 37 + 0x5A) & 255; } return arr[i]; };
  const AW = (arr, i, v, name, line) => { if (i < 0 || i >= arr.length) { warn("aw" + name + line, `ligne ${line} : écriture dans ${name}[${i}], en dehors du tableau.`); return v; } arr[i] = v; return v; };
  const IDIV = (a, b, line) => { if (b === 0) { warn("div" + line, `ligne ${line} : division par zéro.`); return 0; } return Math.trunc(a / b); };
  const IMOD = (a, b, line) => { if (b === 0) { warn("div" + line, `ligne ${line} : division par zéro.`); return 0; } return a % b; };
  M.load = (comp) => {
    const f = new Function("K", "G", "U", "A", "ISRS", "IOR", "IOW", "AR", "AW", "IDIV", "IMOD", "W8u", "W8s", "W16u", "W16s", "W32u", "W32s", comp.init + comp.code);
    f(K, G, U, A, ISRS, IOR, IOW, AR, AW, IDIV, IMOD, RT.W8u, RT.W8s, RT.W16u, RT.W16s, RT.W32u, RT.W32s);
    S.main = { name: "main", gen: U.main(), prio: -1 };
  };
  // --- boucle de simulation jusqu'au cycle « target » (budget en ms de calcul)
  M.run = (target, budgetMs) => {
    const t0 = performance.now(); let n = 0;
    while (K.c < target && !M.err && !M.halted) {
      if ((++n & 63) === 0 && performance.now() - t0 > budgetMs) return false;
      while (M.events.length && M.events[0].c <= K.c) M.events.shift().fn();
      if (S.started && K.c >= S.nextTick) { S.nextTick += CYC_TICK; if (Ieff()) { K.c += 60; doTick(); } else S.tickPend = true; continue; }
      if (S.tickPend && Ieff()) { S.tickPend = false; doTick(); continue; }
      if (Ieff()) { const b = pendingInt(); if (b >= 0) { runISR(b); continue; } }
      let ctx = S.started ? S.cur : S.main;
      if (S.started && !ctx) { ctx = S.cur = pick(); if (ctx) { K.c += ctx !== S.dernier ? 700 : 40; S.dernier = ctx; } }  // changement de contexte : sauvegarde + restauration des registres (~45 µs)
      const lim = Math.min(target, S.started ? S.nextTick : Infinity, M.events.length ? M.events[0].c : Infinity);
      if (!ctx) { if (!S.started) { M.halted = true; M.log.push({ type: "warn", msg: "main() est terminée : le programme s'arrête (il manque une boucle while(1) ?)", t: K.c }); break; } S.idleC += Math.max(0, lim - K.c); K.c = Math.max(K.c, lim); continue; }
      K.lim = lim;
      const c0 = K.c; let r;
      try { r = ctx.gen.next(); } catch (e) { fail(e instanceof RangeError ? "trop d'appels de fonctions imbriqués (récursion infinie ?)" : "erreur interne : " + e.message); break; }
      if (ctx.prio >= 0) ctx.run += K.c - c0;
      if (r.done) {
        if (ctx === S.main) { S.main = null; M.halted = true; M.log.push({ type: "warn", msg: "main() est terminée : le programme s'arrête (il manque une boucle while(1) ?)", t: K.c }); }
        else { fail(`la tâche « ${ctx.name} » est sortie de sa fonction : une tâche doit tourner dans une boucle infinie while(1)`); }
        continue;
      }
      if (r.value === START) {
        S.main = null; S.started = true; S.Ien = true; S.nextTick = K.c + CYC_TICK; S.cur = null;
        if (!S.tasks.length && !S.timers.length) M.log.push({ type: "warn", msg: "vTaskStartScheduler() sans aucune tâche créée : seule la tâche inactive tourne.", t: K.c });
      }
    }
    return true;
  };
  return M;
}
if (typeof module !== "undefined") module.exports = { compileC, createMachine, CErr, CYC_TICK };
