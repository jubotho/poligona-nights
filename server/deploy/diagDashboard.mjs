// The CloudWatch dashboard of the browsers' lines of themselves (a site's `diag` group in
// sites.json: server/diagLog.ts): how fast the game draws on the players' devices, how busy
// and full they are, what they ask our server and how their line is, which devices are the
// slowest, who plays and from where. Each widget is a Logs Insights query over the group,
// run whenever the dashboard is opened (paid by the bytes it reads), a pick of the site at
// its top. Put by scripts/diag-logs.mjs; every field a query reads is written as `${'a.b'}`,
// so tests/diagDashboard.test.ts can hold it to the line (src/render/diagLine.ts and what
// server/diagLog.ts adds).

/** Every field of a line some widget reads (`site`: what each query is filtered by). */
export const READS = new Set(['site']);

/** A query; the fields it reads are its `${}`. */
const q = (parts, ...fields) => {
  for (const f of fields) READS.add(f);
  return parts.reduce((s, p, i) => s + p + (fields[i] ?? ''), '');
};

const playing = q`filter ${'state'} = 'playing'`;
/** Each kind of request a browser counts apart (DIAG.kinds in src/data/diagnostics.ts, and the rest: the test holds them equal). */
const KINDS = ['tiles', 'map', 'places', 'photos', 'imagery', 'people', 'sounds', 'radio', 'voices', 'other'];
const kindRates = KINDS.map((k) => q`coalesce(${`requests.kinds.${k}`}, 0)` + ` as r_${k}`).join(', ');

/**
 * The widgets, row by row: a title, its width of the 24 columns, how it is drawn (a log
 * widget's `view`, or `text`) and its query. Lines are every 5 s a browser, so a stretch's
 * lines over 12 are its minutes.
 */
const ROWS = [
  {
    height: 3,
    widgets: [
      {
        title: '',
        width: 24,
        view: 'text',
        markdown:
          '## Как върви играта при играчите\n' +
          'Всеки браузър праща по ред на всеки 5 s (групата `{group}`, пази се {days} дни): кадри, товар, памет, заявки, връзката, устройството и откъде е. ' +
          'Кадрите, товарът, паметта и качеството се броят само докато се играе (без менюто и паузата). ' +
          'Свои въпроси: **Logs Insights** над `{group}`. Всяко отваряне чете редовете на избраното време: по-кратко време, по-евтино.',
      },
    ],
  },
  {
    height: 6,
    widgets: [
      { title: 'Браузъри и играчи', width: 8, view: 'timeSeries', query: q`stats count_distinct(${'session'}) as browsers, count_distinct(${'name'}) as players by bin(5m)` },
      { title: 'Кадри в секунда', width: 8, view: 'timeSeries', query: `${playing} | ` + q`stats avg(${'fps'}) as average, pct(${'fps'}, 10) as slowest10pct by bin(5m)` },
      {
        title: 'Най-бавният кадър за 5 s и средният (ms)',
        width: 8,
        view: 'timeSeries',
        query: `${playing} | ` + q`stats pct(${'worstMs'}, 50) as worst, pct(${'worstMs'}, 90) as worst90pct, avg(${'frameMs'}) as frame by bin(5m)`,
      },
    ],
  },
  {
    height: 6,
    widgets: [
      {
        title: 'Товар: процесор и видео (%)',
        width: 8,
        view: 'timeSeries',
        query:
          `${playing} | ` +
          q`fields ${'busy'} * 100 as cpuPct, ${'gpu.busy'} * 100 as gpuPct | stats avg(cpuPct) as cpu, pct(cpuPct, 90) as cpu90pct, avg(gpuPct) as gpu, pct(gpuPct, 90) as gpu90pct by bin(5m)`,
      },
      {
        title: 'Памет (MB): на страницата и на плочките',
        width: 8,
        view: 'timeSeries',
        query: `${playing} | ` + q`stats avg(${'memory.usedMb'}) as page, max(${'memory.usedMb'}) as pageMax, avg(${'tiles.mb'}) as tiles by bin(5m)`,
      },
      {
        title: 'Задръжки на главната нишка, на браузър в минута',
        width: 8,
        view: 'timeSeries',
        query: q`filter ispresent(${'stalls.n'}) | stats sum(${'stalls.n'}) / count(*) * 12 as stalls, sum(${'stalls.ms'}) / count(*) * 12 as ms by bin(5m)`,
      },
    ],
  },
  {
    height: 6,
    widgets: [
      {
        title: 'Заявки в секунда на браузър, по вид',
        width: 12,
        view: 'timeSeries',
        stacked: true,
        query: `fields ${kindRates} | stats ${KINDS.map((k) => `avg(r_${k}) as ${k}`).join(', ')} by bin(5m)`,
      },
      {
        title: 'Плочките на Google в секунда на браузър: поискани, пак поискани, от кеша, от сървъра',
        width: 12,
        view: 'timeSeries',
        query: q`filter ispresent(${'tiles.n'}) | stats avg(${'tiles.asked'}) as asked, avg(${'tiles.again'}) as again, avg(${'tileCache.hits'}) as fromCache, avg(${'tileCache.misses'}) as fromServer by bin(5m)`,
      },
    ],
  },
  {
    height: 6,
    widgets: [
      {
        title: 'Връзката до сървъра (ms): отговор и най-дългата пауза',
        width: 8,
        view: 'timeSeries',
        query: q`filter ispresent(${'server.answerMs'}) | stats pct(${'server.answerMs'}, 50) as answer, pct(${'server.answerMs'}, 90) as answer90pct, pct(${'server.gapMs'}, 90) as gap90pct by bin(5m)`,
      },
      {
        title: 'Трафик на браузър (KB/s): файлове, играта към него и от него',
        width: 8,
        view: 'timeSeries',
        query: q`stats avg(${'requests.kb'}) as files, avg(${'server.downKb'}) as gameDown, avg(${'server.upKb'}) as gameUp by bin(5m)`,
      },
      {
        title: 'Качество на картината (0 = най-остро)',
        width: 8,
        view: 'pie',
        query: `${playing} | ` + q`stats count(*) as lines by ${'quality'}`,
      },
    ],
  },
  {
    height: 8,
    widgets: [
      {
        title: 'Най-бавните устройства',
        width: 24,
        view: 'table',
        query:
          `${playing} | ` +
          q`stats avg(${'fps'}) as avgFps, pct(${'fps'}, 10) as fps10pct, pct(${'worstMs'}, 90) as worstMs90pct, avg(${'busy'}) * 100 as cpuPct, avg(${'gpu.busy'}) * 100 as gpuPct, max(${'memory.usedMb'}) as maxMb, count_distinct(${'session'}) as visits by ${'device.kind'}, ${'device.gpu'}, ${'device.model'}, ${'device.os'} | sort avgFps asc | limit 25`,
      },
    ],
  },
  {
    height: 8,
    widgets: [
      {
        title: 'Играчите',
        width: 24,
        view: 'table',
        query: q`filter ispresent(${'name'}) | stats max(@timestamp) as last, count(*) / 12 as minutes, avg(${'fps'}) as avgFps, pct(${'fps'}, 10) as fps10pct, max(${'memory.usedMb'}) as maxMb, latest(${'state'}) as now, latest(${'device.kind'}) as kind, latest(${'device.model'}) as model, latest(${'device.gpu'}) as gpuName, latest(${'device.os'}) as system, latest(${'city'}) as from, latest(${'ip'}) as address by ${'name'} | sort last desc | limit 50`,
      },
    ],
  },
  {
    height: 6,
    widgets: [
      { title: 'Телефон или компютър', width: 6, view: 'pie', query: q`stats count_distinct(${'session'}) as browsers by ${'deviceCdn'}` },
      { title: 'Системи', width: 6, view: 'pie', query: q`stats count_distinct(${'session'}) as browsers by ${'device.os'}` },
      {
        title: 'Откъде играят',
        width: 6,
        view: 'table',
        query: q`stats count_distinct(${'session'}) as browsers, count_distinct(${'name'}) as players by ${'country'}, ${'city'} | sort browsers desc | limit 20`,
      },
      {
        title: 'Версии на играта в браузърите',
        width: 6,
        view: 'table',
        query: q`stats count_distinct(${'session'}) as browsers, max(@timestamp) as last by ${'build'} | sort last desc | limit 10`,
      },
    ],
  },
  {
    height: 8,
    widgets: [
      {
        title: 'Последните редове',
        width: 24,
        view: 'table',
        query: q`fields @timestamp, ${'name'}, ${'state'}, ${'fps'}, ${'worstMs'}, ${'busy'}, ${'memory.usedMb'}, ${'requests.n'}, ${'server.answerMs'}, ${'device.kind'}, ${'device.model'}, ${'device.gpu'}, ${'city'} | sort @timestamp desc | limit 100`,
      },
    ],
  },
];

/** The dashboard's name for a log group: `/poligona/diag` → `poligona-diag`. */
export const dashboardName = (group) => group.replace(/^\/+/, '').replace(/[^A-Za-z0-9_-]+/g, '-');

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The dashboard of one log group, as PutDashboard takes it: `sites` are the sites that write
 * to it (`branch`, the word its lines carry as `site`, and `host`), the first shown at first.
 */
export function dashboard({ group, region, days, sites }) {
  if (!sites.length) throw new Error(`no site writes to ${group}`);
  const siteIs = (s) => `site = '${s.branch}'`;
  const widgets = [];
  let y = 0;
  for (const row of ROWS) {
    let x = 0;
    for (const w of row.widgets) {
      const at = { x, y, width: w.width, height: row.height };
      if (w.view === 'text') {
        widgets.push({ type: 'text', ...at, properties: { markdown: w.markdown.replaceAll('{group}', group).replaceAll('{days}', String(days)) } });
      } else {
        widgets.push({
          type: 'log',
          ...at,
          properties: {
            title: w.title,
            region,
            view: w.view,
            stacked: w.stacked ?? false,
            query: `SOURCE '${group}' | filter ${siteIs(sites[0])} | ${w.query}`,
          },
        });
      }
      x += w.width;
    }
    y += row.height;
  }
  return {
    start: '-P1D',
    periodOverride: 'inherit',
    widgets,
    // the site picked at the top: its filter put in every query in place of the first site's
    variables: [
      {
        type: 'pattern',
        pattern: escape(siteIs(sites[0])),
        inputType: 'select',
        id: 'site',
        label: 'Сайт',
        defaultValue: siteIs(sites[0]),
        visible: true,
        values: sites.map((s) => ({ value: siteIs(s), label: s.host })),
      },
    ],
  };
}

/** For the test: the rows' widths, each row's at most the grid's 24 columns. */
export const ROW_WIDTHS = ROWS.map((r) => r.widgets.reduce((n, w) => n + w.width, 0));
