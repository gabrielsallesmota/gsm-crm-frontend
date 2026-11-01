/*
 * GSM CRM — widget do chatbot do site (plataforma de automações, ADR 0015 do backend).
 *
 * Uso (o código pronto aparece em Configurações → Automações):
 *   <script src="https://<crm>/widget/gsm-chat.js" data-key="gsmpk_..." data-api="https://api..." async></script>
 *
 * - Sem dependências; tudo dentro de um Shadow DOM (o CSS do site não interfere, e vice-versa).
 * - Fala SÓ com a API do CRM (nunca com o n8n). Requisições "simples" (POST text/plain): sem
 *   preflight. O CRM confere a origem do site e a chave pública.
 * - O id do visitante fica no localStorage (a conversa continua na volta); o token da sessão só
 *   em memória.
 * - CPF: só pelo formulário seguro, quando o atendimento pedir, com o texto de autorização. O
 *   número vai direto ao CRM e não aparece na conversa (só a máscara).
 */
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script || window.__gsmChatLoaded) return;
  window.__gsmChatLoaded = true;

  var KEY = script.getAttribute("data-key") || "";
  var API = (script.getAttribute("data-api") || "").replace(/\/+$/, "");
  var TITLE = script.getAttribute("data-title") || "Atendimento";
  var COLOR = script.getAttribute("data-color") || "#12a550";
  if (!KEY || !API) return;

  var STORAGE = "gsm-chat:" + KEY;
  var state = {
    session: null,
    open: false,
    lines: [],
    seen: {},
    last: null,
    handling: "bot",
    sensitive: null,
    pending: false,
    timer: null,
  };

  function visitorId() {
    try {
      return window.localStorage.getItem(STORAGE);
    } catch {
      return null;
    }
  }

  function saveVisitor(id) {
    try {
      window.localStorage.setItem(STORAGE, id);
    } catch {
      /* modo privado: a conversa só não continua na próxima visita */
    }
  }

  function call(path, body) {
    return fetch(API + "/api/v1/chat-widget" + path, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(body),
      credentials: "omit",
    }).then(function (res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (data) {
          if (!res.ok) {
            var err = new Error(data.error || "http_" + res.status);
            err.code = data.error || "http_" + res.status;
            err.status = res.status;
            throw err;
          }
          return data;
        });
    });
  }

  function newId() {
    var a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return "m" + Array.prototype.map.call(a, function (b) {
      return ("0" + b.toString(16)).slice(-2);
    }).join("");
  }

  // ---- UI -------------------------------------------------------------------------------------
  var host = document.createElement("div");
  host.setAttribute("data-gsm-chat", "");
  var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
  root.innerHTML =
    "<style>" +
    ":host{all:initial}" +
    "*{box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
    ".btn{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:58px;height:58px;border-radius:50%;border:0;cursor:pointer;background:" +
    COLOR +
    ";color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center}" +
    ".btn:focus-visible{outline:3px solid #000;outline-offset:3px}" +
    ".panel{position:fixed;right:20px;bottom:90px;z-index:2147483000;width:360px;max-width:calc(100vw - 32px);height:520px;max-height:calc(100vh - 120px);background:#fff;color:#111;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.25);display:none;flex-direction:column;overflow:hidden}" +
    ".panel.open{display:flex}" +
    ".head{background:" +
    COLOR +
    ";color:#fff;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;font-weight:600}" +
    ".head button{background:transparent;border:0;color:#fff;font-size:20px;cursor:pointer;line-height:1}" +
    ".log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f6f7f9}" +
    ".msg{max-width:82%;padding:8px 11px;border-radius:12px;font-size:14px;line-height:1.4;white-space:pre-wrap;word-wrap:break-word}" +
    ".visitor{align-self:flex-end;background:" +
    COLOR +
    ";color:#fff;border-bottom-right-radius:4px}" +
    ".bot,.agent{align-self:flex-start;background:#fff;border:1px solid #e3e6ea;border-bottom-left-radius:4px}" +
    ".agent .who{display:block;font-size:11px;color:#666;margin-bottom:2px}" +
    ".typing{align-self:flex-start;font-size:12px;color:#666}" +
    ".form{display:flex;gap:6px;padding:10px;border-top:1px solid #e3e6ea;background:#fff}" +
    ".form textarea{flex:1;resize:none;border:1px solid #cfd4da;border-radius:10px;padding:8px 10px;font-size:14px;height:42px;color:#111}" +
    ".form button,.secure button{border:0;border-radius:10px;background:" +
    COLOR +
    ";color:#fff;font-weight:600;padding:0 14px;cursor:pointer}" +
    ".form button:disabled,.secure button:disabled{opacity:.5;cursor:not-allowed}" +
    ".secure{padding:10px 12px;border-top:1px solid #e3e6ea;background:#fffbea;display:none;flex-direction:column;gap:8px;font-size:13px}" +
    ".secure.show{display:flex}" +
    ".secure input[type=text]{border:1px solid #cfd4da;border-radius:8px;padding:8px 10px;font-size:15px;letter-spacing:.04em}" +
    ".secure label{display:flex;gap:8px;align-items:flex-start;line-height:1.35}" +
    ".secure .row{display:flex;gap:6px}.secure .row button{padding:8px 14px}" +
    ".err{color:#b00020;font-size:12px}" +
    ".note{font-size:11px;color:#666;text-align:center;padding:4px 8px}" +
    "@media (max-width:480px){.panel{right:8px;left:8px;width:auto;bottom:84px;height:calc(100vh - 110px)}}" +
    "</style>" +
    '<button class="btn" type="button" aria-label="Abrir conversa" aria-expanded="false">' +
    '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5h16v11H8l-4 4V5z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>' +
    "</button>" +
    '<section class="panel" role="dialog" aria-label="' +
    TITLE.replace(/"/g, "&quot;") +
    '">' +
    '<div class="head"><span class="title"></span><button type="button" aria-label="Fechar conversa">×</button></div>' +
    '<div class="log" role="log" aria-live="polite"></div>' +
    '<div class="secure" aria-live="assertive">' +
    '<strong>Informe o CPF com segurança</strong>' +
    '<input type="text" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="000.000.000-00" aria-label="CPF">' +
    '<label><input type="checkbox"> <span class="consent"></span></label>' +
    '<span class="err" role="alert"></span>' +
    '<div class="row"><button type="button" class="send-cpf" disabled>Enviar CPF</button></div>' +
    "</div>" +
    '<form class="form"><textarea aria-label="Sua mensagem" placeholder="Escreva sua mensagem" maxlength="2000"></textarea><button type="submit">Enviar</button></form>' +
    '<div class="note">Atendimento com assistente virtual e equipe.</div>' +
    "</section>";
  document.body.appendChild(host);

  var $ = function (sel) {
    return root.querySelector(sel);
  };
  var btn = $(".btn");
  var panel = $(".panel");
  var log = $(".log");
  var form = $(".form");
  var input = $(".form textarea");
  var sendBtn = $(".form button");
  var secure = $(".secure");
  var cpfInput = $(".secure input[type=text]");
  var consent = $(".secure input[type=checkbox]");
  var consentText = $(".secure .consent");
  var cpfErr = $(".secure .err");
  var cpfBtn = $(".send-cpf");
  $(".title").textContent = TITLE;

  function render() {
    log.innerHTML = "";
    state.lines.forEach(function (line) {
      var div = document.createElement("div");
      div.className = "msg " + line.author;
      if (line.author === "agent") {
        var who = document.createElement("span");
        who.className = "who";
        who.textContent = "Equipe";
        div.appendChild(who);
      }
      div.appendChild(document.createTextNode(line.text));
      log.appendChild(div);
    });
    if (state.pending) {
      var t = document.createElement("div");
      t.className = "typing";
      t.textContent = "digitando…";
      log.appendChild(t);
    }
    log.scrollTop = log.scrollHeight;
    if (state.sensitive && state.sensitive.kind === "cpf") {
      consentText.textContent = state.sensitive.consent_text || "";
      secure.classList.add("show");
    } else {
      secure.classList.remove("show");
    }
  }

  function add(lines) {
    (lines || []).forEach(function (line) {
      if (!line || state.seen[line.id]) return;
      state.seen[line.id] = true;
      state.last = line.at;
      // A cópia local do que o visitante acabou de enviar dá lugar à do servidor (sem duplicar).
      if (line.author === "visitor") {
        for (var i = 0; i < state.lines.length; i++) {
          var local = state.lines[i];
          if (local.id.indexOf("local-") === 0 && local.author === "visitor" && local.text === line.text) {
            state.lines[i] = line;
            return;
          }
        }
      }
      state.lines.push(line);
    });
  }

  function addLocal(author, text) {
    state.lines.push({ id: "local-" + newId(), author: author, text: text, at: null });
  }

  function start() {
    if (state.session) return Promise.resolve();
    return call("/sessions", { public_key: KEY, visitor_id: visitorId() }).then(function (data) {
      state.session = data.session;
      saveVisitor(data.visitor_id);
      state.handling = data.handling;
      state.sensitive = data.sensitive_request;
      add(data.messages);
      if (!data.messages || data.messages.length === 0) addLocal("bot", data.greeting);
      render();
    });
  }

  function poll() {
    if (!state.session) return;
    call("/messages/poll", { session: state.session, after: state.last })
      .then(function (data) {
        var before = state.lines.length;
        add(data.messages);
        state.handling = data.handling;
        state.sensitive = data.sensitive_request;
        if (state.lines.length > before) state.pending = false;
        render();
      })
      .catch(function (err) {
        if (err.status === 401) state.session = null;
      });
  }

  function schedule() {
    clearInterval(state.timer);
    state.timer = setInterval(poll, state.open ? 4000 : 20000);
  }

  function toggle(open) {
    state.open = open;
    panel.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-label", open ? "Fechar conversa" : "Abrir conversa");
    schedule();
    if (open) {
      start()
        .then(function () {
          input.focus();
        })
        .catch(function () {
          addLocal("bot", "O atendimento está indisponível no momento. Tente mais tarde.");
          render();
        });
    }
  }

  btn.addEventListener("click", function () {
    toggle(!state.open);
  });
  $(".head button").addEventListener("click", function () {
    toggle(false);
    btn.focus();
  });

  function send(text) {
    var clientId = newId();
    addLocal("visitor", text);
    state.pending = state.handling === "bot";
    render();
    sendBtn.disabled = true;
    return start()
      .then(function () {
        return call("/messages", {
          session: state.session,
          client_message_id: clientId,
          text: text,
        });
      })
      .then(function (data) {
        state.handling = data.handling;
        if (data.reply) {
          add([data.reply]);
          state.pending = false;
        } else {
          state.pending = !!data.pending;
        }
        render();
        if (state.pending) setTimeout(poll, 2500);
      })
      .catch(function (err) {
        state.pending = false;
        if (err.status === 401) state.session = null;
        addLocal(
          "bot",
          err.code === "rate_limited"
            ? "Muitas mensagens seguidas. Aguarde um instante."
            : "Não conseguimos enviar agora. Tente de novo.",
        );
        render();
      })
      .then(function () {
        sendBtn.disabled = false;
      });
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    input.value = "";
    send(text);
  });
  input.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit"));
    }
  });

  // ---- CPF pelo formulário seguro --------------------------------------------------------------
  function digits(v) {
    return v.replace(/\D/g, "").slice(0, 11);
  }
  function maskCpf(d) {
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d)/, ".$1-$2");
  }
  function refreshCpfButton() {
    cpfBtn.disabled = !(digits(cpfInput.value).length === 11 && consent.checked);
  }
  cpfInput.addEventListener("input", function () {
    cpfInput.value = maskCpf(digits(cpfInput.value));
    cpfErr.textContent = "";
    refreshCpfButton();
  });
  consent.addEventListener("change", refreshCpfButton);
  cpfBtn.addEventListener("click", function () {
    cpfBtn.disabled = true;
    call("/sensitive", {
      session: state.session,
      kind: "cpf",
      value: digits(cpfInput.value),
      consent: consent.checked === true,
    })
      .then(function (data) {
        cpfInput.value = "";
        consent.checked = false;
        state.sensitive = null;
        addLocal("visitor", "CPF informado: " + data.masked);
        if (data.reply) add([data.reply]);
        state.pending = !!data.pending;
        render();
        if (state.pending) setTimeout(poll, 2500);
      })
      .catch(function (err) {
        cpfErr.textContent =
          err.code === "invalid_cpf"
            ? "CPF inválido. Confira os números."
            : "Não foi possível enviar agora. Tente de novo.";
        refreshCpfButton();
      });
  });

  schedule();
})();
