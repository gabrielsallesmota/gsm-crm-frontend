/* global localStorage, document, window */
// Visual V2 é o padrão; `?ui=v1` volta à aparência anterior neste navegador (e `?ui=v2` retorna).
try {
  var asked = /[?&]ui=(v1|v2)(&|$)/.exec(window.location.search);
  if (asked) localStorage.setItem("gsm_ui", asked[1]);
  document.documentElement.setAttribute("data-ui", localStorage.getItem("gsm_ui") === "v1" ? "v1" : "v2");
} catch {
  document.documentElement.setAttribute("data-ui", "v2");
}
// Tema salvo aplicado antes do primeiro paint (ver index.html). Arquivo
// estático, não script inline, para o CSP usar só `script-src 'self'`.
try {
  var saved = localStorage.getItem("gsm_theme");
  document.documentElement.setAttribute("data-theme", saved === "dark" ? "dark" : "light");
} catch {
  document.documentElement.setAttribute("data-theme", "light");
}
