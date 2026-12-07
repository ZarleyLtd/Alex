/**
 * master-clubs.html: the main admin's clubs. Create and edit clubs (limits, default game, hero,
 * status), invite a club's first club admin, open or delete a club.
 */
var MasterClubsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var CLUB_ID_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;
  var clubs = [];

  function brief(text, anchor) {
    BriefMessage.show(text, anchor || document.body, { durationMs: 1400 });
  }

  function clubLink(clubId) {
    return new URL(AppConfig.pageUrl('index.html', null, clubId), window.location.href).href;
  }

  function copy(text, anchor) {
    var done = function () { brief('Copied', anchor); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { brief('Copy failed: select it and copy', anchor); });
    } else {
      brief('Select it and copy', anchor);
    }
  }

  /* ---------- list ---------- */

  function usage(used, max) {
    var full = max > 0 && used >= max;
    return '<dd' + (full ? ' class="is-full"' : '') + '>' + esc(Formatters.limitText(used, max)) + '</dd>';
  }

  function card(c) {
    var l = c.limits;
    return '<article class="card club-card" data-club="' + esc(c.clubId) + '">' +
      '<img class="club-card__thumb" src="' + esc(HeroLibrary.urlForClub(c)) + '" alt="">' +
      '<div class="club-card__body">' +
      '<h2 class="club-card__name">' + esc(c.name) + ' ' +
      (c.status === 'suspended' ? '<span class="badge badge--suspended">Suspended</span>' : '<span class="badge">Active</span>') + '</h2>' +
      '<p class="club-card__id">?club=' + esc(c.clubId) + (c.venue ? ' · ' + esc(c.venue) : '') + '</p>' +
      '<dl class="club-card__stats">' +
      '<dt>Competitions</dt>' + usage(l.competitions, l.maxCompetitions) +
      '<dt>Players</dt>' + usage(l.players, l.maxPlayers) +
      '<dt>Accounts</dt><dd>' + c.members + (c.admins ? ' (' + c.admins + ' club admin' + (c.admins === 1 ? '' : 's') + ')' : ' (no club admin yet)') + '</dd>' +
      '<dt>Game</dt><dd>' + esc(Formatters.gameLabel(c.defaultGame)) + '</dd>' +
      '</dl>' +
      '<div class="club-card__actions">' +
      '<a class="btn btn--small" href="' + esc(AppConfig.pageUrl('index.html', null, c.clubId)) + '" data-keep-href data-help="clubs.open">Open</a>' +
      '<button type="button" class="btn btn--small" data-act="edit" data-help="clubs.edit">Edit</button>' +
      '<button type="button" class="btn btn--small" data-act="invite" data-help="clubs.invite">Invite club admin</button>' +
      '<button type="button" class="btn btn--small btn--quiet" data-act="delete" data-help="clubs.delete">Delete</button>' +
      '</div></div></article>';
  }

  function render() {
    var box = document.getElementById('club-list');
    box.innerHTML = clubs.length
      ? clubs.map(card).join('')
      : '<p class="muted">No clubs yet. Use <strong>New club</strong> to set one up.</p>';
  }

  function load() {
    return ApiClient.post('listClubs', {}, '')
      .then(function (res) {
        clubs = res.clubs || [];
        render();
      })
      .catch(function (err) {
        document.getElementById('club-list').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
  }

  function find(clubId) {
    return clubs.filter(function (c) { return c.clubId === clubId; })[0] || null;
  }

  /* ---------- create / edit ---------- */

  function gameOptions(selected) {
    return Object.keys(Formatters.GAME_LABELS).map(function (k) {
      return '<option value="' + k + '"' + (k === selected ? ' selected' : '') + '>' + esc(Formatters.GAME_LABELS[k]) + '</option>';
    }).join('');
  }

  function input(name, label, value, extra, hint) {
    return '<label class="field"><span class="field__label">' + esc(label) + '</span>' +
      '<input class="field__input" name="' + name + '" value="' + esc(value == null ? '' : value) + '"' + (extra || '') + '>' +
      (hint ? '<span class="field__hint">' + hint + '</span>' : '') + '</label>';
  }

  function heroPicker(selectedKey) {
    var key = HeroLibrary.find(selectedKey) ? selectedKey : HeroLibrary.DEFAULT_KEY;
    return '<fieldset class="hero-picker" data-help="clubs.hero"><legend>Hero picture</legend>' +
      HeroLibrary.items.map(function (h) {
        return '<label class="hero-option"><input type="radio" name="heroKey" value="' + h.key + '"' + (h.key === key ? ' checked' : '') + '>' +
          '<img src="' + h.src + '" alt=""><span>' + esc(h.label) + '</span></label>';
      }).join('') + '</fieldset>';
  }

  function openEdit(existing) {
    var isNew = !existing;
    var c = existing || { clubId: '', name: '', shortName: '', venue: '', contact: '', defaultGame: 'snooker', heroKey: HeroLibrary.DEFAULT_KEY, heroUrl: '', status: 'active', limits: { maxCompetitions: 5, maxPlayers: 40 } };
    var pendingUpload = null;
    var removeUpload = false;

    var body =
      (isNew
        ? input('clubId', 'Club ID', '', ' maxlength="30" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="e.g. riverside" data-help="clubs.clubId"',
          'Lowercase letters, digits and hyphens. It goes in the club\'s link and can\'t be changed later.')
        : '<p class="muted small">Club ID <strong>' + esc(c.clubId) + '</strong> &middot; ' + esc(clubLink(c.clubId)) + '</p>') +
      '<div class="field-row">' +
      input('name', 'Name', c.name, ' maxlength="120" required data-help="clubs.name"') +
      input('shortName', 'Short name', c.shortName, ' maxlength="40" data-help="clubs.shortName"', 'Shown beside the Alex wordmark. Leave blank to use the name.') +
      input('venue', 'Venue', c.venue, ' maxlength="200" data-help="clubs.venue"') +
      input('contact', 'Contact', c.contact, ' maxlength="200" data-help="clubs.contact"', 'Shown on the club\'s Home page.') +
      '<label class="field"><span class="field__label">Default game</span><select class="field__input" name="defaultGame" data-help="clubs.defaultGame">' + gameOptions(c.defaultGame) + '</select>' +
      '<span class="field__hint">New competitions start with this game.</span></label>' +
      (isNew ? '' :
        '<label class="field"><span class="field__label">Status</span><select class="field__input" name="status" data-help="clubs.status">' +
        '<option value="active"' + (c.status === 'active' ? ' selected' : '') + '>Active</option>' +
        '<option value="suspended"' + (c.status === 'suspended' ? ' selected' : '') + '>Suspended</option></select>' +
        '<span class="field__hint">A suspended club\'s pages are closed to everyone but you.</span></label>') +
      input('maxCompetitions', 'Competition limit', c.limits.maxCompetitions, ' type="number" min="0" max="1000" step="1" inputmode="numeric" data-help="clubs.maxCompetitions"',
        'Competitions that are not archived. 0 means no limit.' + (isNew ? '' : ' In use: ' + c.limits.competitions + '.')) +
      input('maxPlayers', 'Player limit', c.limits.maxPlayers, ' type="number" min="0" max="10000" step="1" inputmode="numeric" data-help="clubs.maxPlayers"',
        'Active players. 0 means no limit.' + (isNew ? '' : ' In use: ' + c.limits.players + '.')) +
      '</div>' +
      heroPicker(c.heroKey) +
      '<div class="hero-upload">' +
      '<img class="hero-upload__preview" alt="Uploaded photo"' + (c.heroUrl ? ' src="' + esc(c.heroUrl) + '"' : ' hidden') + '>' +
      '<label class="btn btn--small" data-help="clubs.heroUpload">Upload a photo<input type="file" accept="image/*" class="visually-hidden" name="heroFile"></label>' +
      '<button type="button" class="btn btn--small btn--quiet js-hero-remove" data-help="clubs.heroRemove"' + (c.heroUrl ? '' : ' hidden') + '>Remove photo</button>' +
      '</div>' +
      '<p class="field__hint js-hero-note">' + (c.heroUrl ? 'The uploaded photo is shown instead of the picture chosen above.' : 'A photo you upload is shown instead of the picture chosen above.') + '</p>';

    var form = AccountSession.openDialog({
      title: isNew ? 'New club' : 'Edit ' + c.name,
      className: 'account-dialog__card--wide',
      body: body,
      submitLabel: isNew ? 'Create club' : 'Save',
      onSubmit: function (f) { return save(f); }
    });

    var picker = form.querySelector('.hero-picker');
    var preview = form.querySelector('.hero-upload__preview');
    var removeBtn = form.querySelector('.js-hero-remove');
    var note = form.querySelector('.js-hero-note');
    function syncHero() {
      var hasPhoto = !!pendingUpload || (!!c.heroUrl && !removeUpload);
      picker.classList.toggle('is-overridden', hasPhoto);
      preview.hidden = !hasPhoto;
      removeBtn.hidden = !hasPhoto;
      note.textContent = hasPhoto
        ? 'The uploaded photo is shown instead of the picture chosen above.'
        : 'A photo you upload is shown instead of the picture chosen above.';
    }
    syncHero();

    form.elements.heroFile.addEventListener('change', function () {
      var file = form.elements.heroFile.files && form.elements.heroFile.files[0];
      if (!file) return;
      AccountSession.showDialogError('');
      WorkingIndicator.withWorking(ImageCompress.compressImage(file), 'Compressing…')
        .then(function (img) {
          pendingUpload = img;
          removeUpload = false;
          preview.src = img.dataUrl;
          syncHero();
        })
        .catch(function (err) { AccountSession.showDialogError(err.message); })
        .then(function () { form.elements.heroFile.value = ''; });
    });
    removeBtn.addEventListener('click', function () {
      if (pendingUpload) {
        pendingUpload = null;
        if (c.heroUrl && !removeUpload) preview.src = c.heroUrl;
      } else {
        removeUpload = true;
      }
      syncHero();
    });

    var savedId = '';
    function save(f) {
      var clubId = savedId || (isNew ? String(f.elements.clubId.value || '').trim().toLowerCase() : c.clubId);
      if (isNew && !CLUB_ID_RE.test(clubId)) {
        return Promise.reject(new Error('The club ID must be 2 to 30 lowercase letters, digits or hyphens.'));
      }
      var heroChoice = f.querySelector('input[name=heroKey]:checked');
      var payload = {
        clubId: clubId,
        isNew: isNew && !savedId,
        name: f.elements.name.value.trim(),
        shortName: f.elements.shortName.value.trim(),
        venue: f.elements.venue.value.trim(),
        contact: f.elements.contact.value.trim(),
        defaultGame: f.elements.defaultGame.value,
        maxCompetitions: f.elements.maxCompetitions.value,
        maxPlayers: f.elements.maxPlayers.value,
        heroKey: heroChoice ? heroChoice.value : HeroLibrary.DEFAULT_KEY,
        status: isNew ? 'active' : f.elements.status.value
      };
      if (!payload.name) return Promise.reject(new Error('The club needs a name.'));
      var steps = ApiClient.post('upsertClub', payload, '').then(function () { savedId = clubId; });
      if (removeUpload && c.heroUrl && !pendingUpload) {
        steps = steps.then(function () { return ApiClient.post('removeClubHero', { clubId: clubId }, ''); });
      }
      if (pendingUpload) {
        steps = steps.then(function () {
          return ApiClient.post('uploadClubHero', { clubId: clubId, base64: pendingUpload.base64, mimeType: pendingUpload.mimeType }, '');
        });
      }
      return steps.then(function () {
        AppConfig.forgetClub(clubId);
        AccountSession.closeDialog();
        return load();
      }).then(function () {
        brief(isNew ? 'Club created' : 'Saved', document.getElementById('club-new'));
        if (isNew) offerInvite(clubId);
      });
    }
  }

  /* ---------- invite the first club admin ---------- */

  function offerInvite(clubId) {
    var c = find(clubId);
    ConfirmDialog.show({
      title: 'Club created',
      message: 'Make an invite code for ' + (c ? c.name : clubId) + '\'s first club admin now?',
      confirmLabel: 'Make code',
      cancelLabel: 'Later'
    }).then(function (yes) {
      if (yes) invite(clubId);
    });
  }

  function invite(clubId) {
    var c = find(clubId);
    WorkingIndicator.withWorking(
      ApiClient.post('issueInvite', { clubId: clubId, role: 'admin', label: 'Club admin invite' }, clubId),
      'Making a code…'
    ).then(function (res) {
      var link = clubLink(clubId);
      var form = AccountSession.openDialog({
        title: 'Club admin invite',
        body:
          '<p>For a club admin of <strong>' + esc(c ? c.name : clubId) + '</strong>. It works once, until ' + esc(Formatters.formatDate(res.expiresAt)) + '.</p>' +
          '<div class="code-box" data-help="clubs.inviteCode">' + esc(res.code) + '</div>' +
          '<div class="copy-row"><button type="button" class="btn btn--small js-copy-code">Copy code</button></div>' +
          '<div class="copy-row"><input class="field__input" readonly value="' + esc(link) + '" aria-label="Club link">' +
          '<button type="button" class="btn btn--small js-copy-link">Copy link</button></div>' +
          '<p class="small muted">Send both to the club admin. On the club\'s page they tap <strong>Connect</strong>, then <strong>Register with an invite code</strong>, enter the code, and choose a nickname and password.</p>'
      });
      form.querySelector('.js-copy-code').addEventListener('click', function (e) { copy(res.code, e.currentTarget); });
      form.querySelector('.js-copy-link').addEventListener('click', function (e) { copy(link, e.currentTarget); });
    }).catch(function (err) {
      brief(err.message);
    });
  }

  /* ---------- delete ---------- */

  function openDelete(c) {
    AccountSession.openDialog({
      title: 'Delete ' + c.name,
      body:
        '<p>This deletes the club and <strong>everything in it</strong>: players, competitions, fixtures, results, breaks, handicaps, photos and account links. It can\'t be undone.</p>' +
        '<label class="field"><span class="field__label">Type <strong>' + esc(c.clubId) + '</strong> to confirm</span>' +
        '<input class="field__input" name="confirm" autocomplete="off" autocapitalize="off" spellcheck="false" data-help="clubs.deleteConfirm"></label>',
      submitLabel: 'Delete club',
      onSubmit: function (f) {
        var typed = String(f.elements.confirm.value || '').trim().toLowerCase();
        if (typed !== c.clubId) return Promise.reject(new Error('Type the club ID exactly to confirm.'));
        return ApiClient.post('deleteClub', { clubId: c.clubId, confirm: typed }, '').then(function () {
          AppConfig.forgetClub(c.clubId);
          AccountSession.closeDialog();
          brief('Club deleted', document.getElementById('club-new'));
          return load();
        });
      }
    });
    var submit = document.querySelector('.account-dialog__submit');
    if (submit) submit.classList.replace('btn--primary', 'btn--danger');
  }

  /* ---------- init ---------- */

  function init() {
    AppConfig.init().then(function (club) { if (club) SiteNav.setClub(club); });
    AccountSession.gatePage({ role: 'admin', content: '#master-clubs-root' }).then(function (ok) {
      if (!ok) return;
      document.getElementById('club-new').addEventListener('click', function () { openEdit(null); });
      document.getElementById('club-list').addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-act]');
        if (!btn) return;
        var c = find(btn.closest('[data-club]').getAttribute('data-club'));
        if (!c) return;
        var act = btn.getAttribute('data-act');
        if (act === 'edit') openEdit(c);
        else if (act === 'invite') invite(c.clubId);
        else if (act === 'delete') openDelete(c);
      });
      load();
    });
  }

  return { init: init };
})();
