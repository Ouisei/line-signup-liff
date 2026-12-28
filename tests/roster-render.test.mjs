import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = page.indexOf('function renderRosterPanel(');
const end = page.indexOf('\nfunction openRosterSheet(', start);
assert.ok(start >= 0 && end > start, 'Roster renderer must be present');
const source = page.slice(start, end);

const translations = {
  ja: { wait: 'キャンセル待ち', me: '自分' },
  zh: { wait: '候补', me: '自己' },
  en: { wait: 'WAITLIST', me: 'Me' }
};

function render(lang, singleGrid) {
  const rows = [
    { activityId: 1, userId: 'U14', userName: 'U14', status: 'CONFIRMED' },
    { activityId: 1, userId: 'U15', userName: 'U15', status: 'CONFIRMED' },
    { activityId: 1, userId: 'W1', userName: 'W1', status: 'WAITLIST', queueSeq: 4 },
    { activityId: 1, userId: 'W2', userName: 'Long username', status: 'WAITLIST', queueSeq: 8 }
  ];
  const labels = translations[lang];
  const context = {
    state: { currentUser: 'W2' },
    t: key => ({
      'status.WAITLIST': labels.wait,
      'status.short.WAITLIST': labels.wait,
      'status.short.CONFIRMED': 'Confirmed',
      'status.short.RESERVED': 'Reserved',
      'status.short.PENDING_CONTACT': 'Pending',
      'user.meTag': labels.me
    })[key] || key,
    escapeHtml: value => String(value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]),
    waitlistPosition: (actId, seq) => rows
      .filter(row => row.activityId === actId && row.status === 'WAITLIST')
      .sort((a, b) => a.queueSeq - b.queueSeq)
      .findIndex(row => row.queueSeq === seq) + 1
  };
  const renderRosterPanel = vm.runInNewContext(`${source}\nrenderRosterPanel`, context);
  return renderRosterPanel({ id: 1 }, rows, { singleGrid });
}

for (const [lang, labels] of Object.entries(translations)) {
  test(`detail roster combines waitlist positions and keeps identity together (${lang})`, () => {
    const html = render(lang, true);
    assert.equal((html.match(/class="roster-badge /g) || []).length, 4);
    assert.equal((html.match(/class="roster-identity"/g) || []).length, 4);
    assert.ok(html.includes(`>${labels.wait} #1</span>`));
    assert.ok(html.includes(`>${labels.wait} #2</span>`));
    assert.ok(html.includes(`<span class="roster-name">Long username</span><span class="me-tag">${labels.me}</span></span>`));
    assert.doesNotMatch(html, /class="wait-no"/);
  });
}

test('separate roster sheet retains its existing position markers', () => {
  const html = render('ja', false);
  assert.equal((html.match(/class="wait-no"/g) || []).length, 2);
});
