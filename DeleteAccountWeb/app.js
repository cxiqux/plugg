// Exclusão de conta fora do app: celular → código por SMS → exclusão.
// Rotas da DriverAppAPI: POST /v1/auth/account-deletion/request · /confirm e POST /v1/auth/otp/resend.
// Nada é guardado no navegador.
(function () {
  'use strict';

  var cfg = window.EXCLUIR_CONTA_CONFIG || {};
  var API = String(cfg.apiUrl || '').replace(/\/+$/, '');
  var TIMEOUT_MS = 15000;
  var RESEND_WAIT_SEC = 60;

  var $ = function (id) {
    return document.getElementById(id);
  };
  var el = {
    erro: $('erro'),
    info: $('info'),
    passoCelular: $('passo-celular'),
    passoCodigo: $('passo-codigo'),
    feito: $('feito'),
    celular: $('celular'),
    enviar: $('enviar'),
    enviadoPara: $('enviado-para'),
    codigo: $('codigo'),
    palavra: $('palavra'),
    excluir: $('excluir'),
    reenviar: $('reenviar'),
    trocar: $('trocar'),
    suporte: $('suporte'),
    suporteLink: $('suporte-link'),
    privacidade: $('privacidade'),
  };

  var state = { challengeId: null, phone: '', timer: null };

  // Sem API configurada (backend ainda não publicado): mostra o aviso e não chama nada.
  if (!API) {
    $('fluxo').hidden = true;
    $('indisponivel').hidden = false;
  }

  // ── Links opcionais ──
  if (cfg.supportUrl) {
    el.suporteLink.href = cfg.supportUrl;
    el.suporteLink.textContent = cfg.supportLabel || 'Fale com o atendimento';
    el.suporte.hidden = false;
  }
  if (cfg.privacyUrl) {
    el.privacidade.href = cfg.privacyUrl;
    el.privacidade.hidden = false;
  }

  // ── Celular: mesma máscara e regra do app (AppMotorista/src/lib/documents.ts) ──
  var onlyDigits = function (v) {
    return String(v).replace(/\D/g, '');
  };
  function maskPhone(v) {
    var d = onlyDigits(v).slice(0, 11);
    if (d.length <= 2) return d.length ? '(' + d : '';
    if (d.length <= 7) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
    return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
  }
  var isValidMobile = function (v) {
    return /^[1-9]{2}9\d{8}$/.test(onlyDigits(v));
  };

  el.celular.addEventListener('input', function () {
    el.celular.value = maskPhone(el.celular.value);
  });
  el.codigo.addEventListener('input', function () {
    el.codigo.value = onlyDigits(el.codigo.value).slice(0, 6);
  });

  // ── Mensagens ──
  function showError(text) {
    el.info.hidden = true;
    el.erro.textContent = text;
    el.erro.hidden = !text;
  }
  function showInfo(text) {
    el.erro.hidden = true;
    el.info.textContent = text;
    el.info.hidden = !text;
  }
  function minutes(sec) {
    var m = Math.max(1, Math.ceil(Number(sec || 60) / 60));
    return m === 1 ? '1 minuto' : m + ' minutos';
  }
  function messageFor(err) {
    switch (err.code) {
      case 'network':
        return 'Não foi possível falar com o servidor. Confira sua conexão e tente de novo.';
      case 'rate_limited':
        return 'Muitas tentativas. Tente de novo em ' + minutes(err.retryAfterSec) + '.';
      case 'otp_invalid': {
        var left = err.remainingAttempts;
        if (left === 1) return 'Código incorreto. Resta 1 tentativa.';
        return typeof left === 'number' ? 'Código incorreto. Restam ' + left + ' tentativas.' : 'Código incorreto.';
      }
      case 'otp_expired':
        return 'Código vencido ou inválido. Peça um novo código.';
      case 'factor_locked':
        return 'Muitas tentativas erradas com este código. Peça um novo código.';
      case 'active_session_exists':
        return 'Você tem uma recarga em andamento. Encerre a recarga no app e tente de novo com o mesmo código.';
      case 'validation_error':
        return (err.errors && err.errors[0] && err.errors[0].message) || 'Confira os dados informados.';
      default:
        return 'Não foi possível concluir agora. Tente de novo em instantes.';
    }
  }

  // ── API ──
  function post(path, body) {
    var ctrl = new AbortController();
    var t = setTimeout(function () {
      ctrl.abort();
    }, TIMEOUT_MS);
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Client-Id': cfg.clientId || '' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
      .catch(function () {
        throw { code: 'network', status: 0 };
      })
      .then(function (res) {
        clearTimeout(t);
        var isJson = (res.headers.get('content-type') || '').indexOf('json') >= 0;
        var parse = isJson && res.status !== 204 ? res.json().catch(function () { return null; }) : Promise.resolve(null);
        return parse.then(function (data) {
          if (res.ok) return data;
          var e = data || {};
          var retry = res.headers.get('retry-after');
          throw {
            status: res.status,
            code: typeof e.code === 'string' ? e.code : 'http_' + res.status,
            remainingAttempts: e.remainingAttempts,
            retryAfterSec: e.retryAfterSec !== undefined ? e.retryAfterSec : retry ? Number(retry) : undefined,
            errors: e.errors,
          };
        });
      });
  }

  function busy(button, on, label) {
    button.disabled = on;
    if (label) button.textContent = label;
  }

  // ── Reenvio com espera ──
  function startResendTimer(sec) {
    clearInterval(state.timer);
    var left = sec;
    el.reenviar.disabled = true;
    el.reenviar.textContent = 'Reenviar código em ' + left + ' s';
    state.timer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        clearInterval(state.timer);
        el.reenviar.disabled = false;
        el.reenviar.textContent = 'Reenviar código';
      } else {
        el.reenviar.textContent = 'Reenviar código em ' + left + ' s';
      }
    }, 1000);
  }

  // ── Passo 1: celular ──
  el.passoCelular.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!isValidMobile(el.celular.value)) {
      showError('Informe o celular com DDD, por exemplo (11) 91234-5678.');
      el.celular.focus();
      return;
    }
    state.phone = onlyDigits(el.celular.value);
    busy(el.enviar, true, 'Enviando…');
    post('/v1/auth/account-deletion/request', { phone: state.phone })
      .then(function (r) {
        state.challengeId = r && r.challengeId;
        // A API não diz se o celular tem conta: a mensagem também não.
        el.enviadoPara.textContent =
          'Se ' + maskPhone(state.phone) + ' tiver uma conta, enviamos um código por SMS. Ele vale por 10 minutos.';
        showError('');
        el.passoCelular.hidden = true;
        el.passoCodigo.hidden = false;
        el.codigo.value = '';
        el.palavra.value = '';
        startResendTimer(RESEND_WAIT_SEC);
        el.codigo.focus();
      })
      .catch(function (err) {
        showError(messageFor(err));
      })
      .then(function () {
        busy(el.enviar, false, 'Enviar código');
      });
  });

  // ── Passo 2: código + EXCLUIR ──
  el.passoCodigo.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var code = onlyDigits(el.codigo.value);
    if (code.length !== 6) {
      showError('Digite o código de 6 dígitos que chegou por SMS.');
      el.codigo.focus();
      return;
    }
    if (el.palavra.value.trim().toUpperCase() !== 'EXCLUIR') {
      showError('Digite EXCLUIR para confirmar.');
      el.palavra.focus();
      return;
    }
    busy(el.excluir, true, 'Excluindo…');
    post('/v1/auth/account-deletion/confirm', { challengeId: state.challengeId, code: code, confirm: 'EXCLUIR' })
      .then(function () {
        clearInterval(state.timer);
        state.challengeId = null;
        el.passoCodigo.hidden = true;
        el.erro.hidden = true;
        el.info.hidden = true;
        el.feito.hidden = false;
        el.feito.scrollIntoView({ behavior: 'smooth', block: 'center' });
      })
      .catch(function (err) {
        showError(messageFor(err));
        busy(el.excluir, false, 'Excluir minha conta');
      });
  });

  // Reenvio: 404 (celular sem conta) aparece como sucesso, para não revelar se a conta existe.
  el.reenviar.addEventListener('click', function () {
    if (!state.challengeId) return;
    el.reenviar.disabled = true;
    post('/v1/auth/otp/resend', { challengeId: state.challengeId })
      .then(function () {
        showInfo('Se o celular tiver conta, enviamos um novo código.');
        startResendTimer(RESEND_WAIT_SEC);
      })
      .catch(function (err) {
        if (err.status === 404) {
          showInfo('Se o celular tiver conta, enviamos um novo código.');
          startResendTimer(RESEND_WAIT_SEC);
          return;
        }
        showError(messageFor(err));
        if (err.code === 'rate_limited' && err.retryAfterSec) startResendTimer(Number(err.retryAfterSec));
        else el.reenviar.disabled = false;
      });
  });

  el.trocar.addEventListener('click', function () {
    clearInterval(state.timer);
    state.challengeId = null;
    showError('');
    el.passoCodigo.hidden = true;
    el.passoCelular.hidden = false;
    el.celular.focus();
  });
})();
