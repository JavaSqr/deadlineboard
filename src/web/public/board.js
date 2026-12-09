(function () {
  var root = document.getElementById('board');
  var tg = window.Telegram && window.Telegram.WebApp;
  var OVERDUE_SHOWN = 5;
  var showAllOverdue = false;
  var current = '';

  if (tg && tg.initData) {
    tg.ready();
    tg.expand();
    tg.setHeaderColor('#100f0e');
    tg.setBackgroundColor('#100f0e');
    tg.BackButton.onClick(function () {
      if (history.length > 1) {
        history.back();
      } else {
        location.hash = '#/';
      }
    });
  }

  if (/[?&](msg|err)=/.test(location.search)) {
    history.replaceState(null, '', location.pathname + location.hash);
  }

  function all(selector, scope) {
    return Array.prototype.slice.call((scope || root).querySelectorAll(selector));
  }

  function leftText(deadline, now) {
    var diff = deadline - now;
    var minutes = Math.floor(Math.abs(diff) / 60000);
    var days = Math.floor(minutes / 1440);
    var hours = Math.floor((minutes % 1440) / 60);
    var mins = minutes % 60;
    var text = days > 0 ? days + 'd ' + hours + 'h' : hours > 0 ? hours + 'h ' + mins + 'm' : mins + 'm';
    return { text: text, late: diff < 0 };
  }

  function clock(now) {
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  }

  function tick() {
    var now = Date.now();
    all('[data-left]').forEach(function (node) {
      var left = leftText(Number(node.parentNode.dataset.deadline), now);
      node.textContent = left.late ? left.text + ' late' : left.text;
    });
    all('[data-big]').forEach(function (node) {
      var left = leftText(Number(node.dataset.deadline), now);
      node.textContent = left.text;
      node.parentNode.querySelector('[data-word]').textContent = left.late ? 'late' : 'left';
    });
    all('[data-now]').forEach(function (node) {
      node.textContent = clock(new Date(now));
    });
  }

  function summary(rows) {
    var now = Date.now();
    var over = 0;
    var day = 0;
    var week = 0;
    rows.forEach(function (row) {
      var diff = Number(row.dataset.deadline) - now;
      if (diff <= 0) {
        over += 1;
      } else {
        if (diff < 86400000) {
          day += 1;
        }
        if (diff < 7 * 86400000) {
          week += 1;
        }
      }
    });
    var parts = [];
    if (over) {
      parts.push('<b class="red">' + over + '</b> overdue');
    }
    if (day) {
      parts.push('<b>' + day + '</b> due in 24 hours');
    }
    if (week) {
      parts.push('<b>' + week + '</b> due in 7 days');
    }
    return parts.length ? parts.join(' · ') : 'Nothing due in the next 7 days.';
  }

  function applyFilter(groupId) {
    var view = root.querySelector('[data-view="deadlines"]');
    var rows = all('[data-item]', view);
    var shown = [];
    rows.forEach(function (row) {
      var match = !groupId || row.dataset.group === groupId || row.dataset.parent === groupId;
      row.hidden = !match;
      if (match) {
        shown.push(row);
      }
    });
    var overdueRows = all('.over [data-item]', view).filter(function (row) { return !row.hidden; });
    var more = view.querySelector('[data-more]');
    if (more) {
      overdueRows.forEach(function (row, index) {
        row.hidden = !showAllOverdue && index >= OVERDUE_SHOWN;
      });
      var hiddenCount = overdueRows.length - OVERDUE_SHOWN;
      more.hidden = showAllOverdue || hiddenCount <= 0;
      more.textContent = 'Show ' + hiddenCount + ' older';
    }
    all('[data-block]', view).forEach(function (block) {
      block.hidden = !all('[data-item]', block).some(function (row) { return !row.hidden; });
    });
    var empty = view.querySelector('[data-empty]');
    if (empty) {
      empty.hidden = shown.length > 0;
    }
    var summaryNode = view.querySelector('[data-summary]');
    if (summaryNode) {
      summaryNode.innerHTML = summary(shown);
    }
    var label = '';
    all('[data-filter]', view).forEach(function (link) {
      var on = link.dataset.filter === (groupId || '');
      link.classList.toggle('on', on);
      if (on && groupId) {
        label = link.textContent;
      }
    });
    var name = view.querySelector('[data-filter-name]');
    if (name) {
      name.textContent = label;
    }
    var select = view.querySelector('select[name="group"]');
    if (select && groupId) {
      select.value = groupId;
    }
  }

  function route() {
    var path = location.hash.replace(/^#\/?/, '');
    var filter = '';
    var match = path.match(/^in\/(\d+)$/);
    if (match) {
      filter = match[1];
      path = '';
    }
    var name = path || 'deadlines';
    var target = root.querySelector('.view[data-view="' + name.replace(/[^\w/]/g, '') + '"]')
      || root.querySelector('.view[data-view="missing"]');
    all('.view').forEach(function (view) {
      view.classList.toggle('on', view === target);
    });
    var tab = /^g(roups|\/)/.test(name) ? 'groups' : 'deadlines';
    all('[data-tab]', document).forEach(function (link) {
      link.classList.toggle('on', link.dataset.tab === tab);
    });
    if (name === 'deadlines') {
      applyFilter(filter);
    }
    document.title = (target.dataset.title || 'DeadlineBoard') + ' - DeadlineBoard';
    if (tg && tg.initData) {
      if (name === 'deadlines' && !filter || name === 'groups') {
        tg.BackButton.hide();
      } else {
        tg.BackButton.show();
      }
    }
    var key = name + ':' + filter;
    if (key !== current) {
      window.scrollTo(0, 0);
    }
    current = key;
  }

  function flashLater() {
    all('[data-flash]').forEach(function (node) {
      setTimeout(function () {
        node.classList.add('gone');
        setTimeout(function () { node.remove(); }, 400);
      }, 5000);
    });
  }

  function showError(text) {
    var node = document.createElement('p');
    node.className = 'flash err';
    node.setAttribute('data-flash', '');
    node.textContent = text;
    root.insertBefore(node, root.firstChild);
    flashLater();
  }

  root.addEventListener('submit', function (event) {
    var form = event.target;
    if (form.method.toLowerCase() !== 'post') {
      return;
    }
    event.preventDefault();
    if (form.dataset.confirm && !window.confirm(form.dataset.confirm)) {
      return;
    }
    var buttons = all('button', form);
    buttons.forEach(function (button) { button.disabled = true; });
    fetch(form.action, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Board': '1', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(new FormData(form)).toString()
    }).then(function (response) {
      return response.text().then(function (html) {
        var fresh = new DOMParser().parseFromString(html, 'text/html').getElementById('board');
        if (!fresh) {
          location.reload();
          return;
        }
        root.innerHTML = fresh.innerHTML;
        var hash = response.headers.get('X-Hash') || location.hash || '#/';
        if (location.hash === hash) {
          route();
        } else {
          location.hash = hash;
        }
        tick();
        flashLater();
      });
    }).catch(function () {
      buttons.forEach(function (button) { button.disabled = false; });
      showError('The server is not reachable. Try again.');
    });
  });

  root.addEventListener('click', function (event) {
    var toggle = event.target.closest('[data-toggle]');
    if (toggle) {
      var panel = root.querySelector('[data-panel="' + toggle.dataset.toggle + '"]');
      if (panel) {
        panel.hidden = !panel.hidden;
        var field = panel.querySelector('input:not([type=hidden]), textarea');
        if (!panel.hidden && field) {
          field.focus();
        }
      }
      return;
    }
    var copy = event.target.closest('[data-copy]');
    if (copy && navigator.clipboard) {
      navigator.clipboard.writeText(copy.dataset.copy).then(function () {
        copy.textContent = 'Copied';
        setTimeout(function () { copy.textContent = 'Copy'; }, 1500);
      });
      return;
    }
    if (event.target.closest('[data-more]')) {
      showAllOverdue = true;
      route();
    }
  });

  window.addEventListener('hashchange', route);
  route();
  tick();
  flashLater();
  setInterval(tick, 30000);
})();
