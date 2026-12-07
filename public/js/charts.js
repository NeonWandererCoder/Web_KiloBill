/* ==========================================================================
   KILOBILL INTERACTIVE VANILLA SVG CHARTS LIBRARY (window.KiloCharts)
   Zero-dependency, 100% offline LAN ready, smart edge-clamped tooltips & PH formatting
   ========================================================================== */
(function (global) {
  'use strict';

  const DEFAULT_PALETTE = [
    '#1B365D', // Deep Navy
    '#C86D1F', // Copper
    '#0F766E', // Industrial Teal
    '#D97706', // Amber
    '#DC2626', // Crimson
    '#2563EB', // Steel Blue
    '#475569', // Slate
    '#7C3AED'  // Accent Purple
  ];

  const EMPTY_ICON = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:6px;" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>';

  let scrollHideBound = false;

  function esc(s) {
    return (global.KiloBill && global.KiloBill.esc)
      ? global.KiloBill.esc(s)
      : String(s == null ? '' : s)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
  }

  function fmtVal(val, prefix, suffix) {
    const n = Number(val) || 0;
    const p = prefix || '';
    const s = suffix || '';
    if (p === '₱') {
      return (n < 0 ? '-₱' : '₱') + Math.abs(n).toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }) + s;
    }
    if (s.trim() === 'kg') {
      return n.toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }) + (s.startsWith(' ') ? s : ' ' + s);
    }
    if (s.trim() === 'pcs') {
      const isInt = Math.abs(n - Math.round(n)) < 0.0005;
      return n.toLocaleString('en-PH', {
        minimumFractionDigits: 0,
        maximumFractionDigits: isInt ? 0 : 2
      }) + (s.startsWith(' ') ? s : ' ' + s);
    }
    return p + n.toLocaleString('en-PH', { maximumFractionDigits: 2 }) + s;
  }

  function fmtCompactAxis(val, prefix, suffix) {
    const n = Number(val) || 0;
    const p = prefix || '';
    const rawSuffix = suffix || '';
    const s = rawSuffix
      ? (rawSuffix.trim() === 'kg' ? ' kg' : rawSuffix.trim() === 'pcs' ? ' pcs' : rawSuffix)
      : '';
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e6) return sign + p + (abs / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' + s;
    if (abs >= 1e3) return sign + p + (abs / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' + s;
    // Preserve decimals cleanly for small per-kg rates (e.g. ₱68.50)
    if (abs > 0 && abs < 100 && Math.abs(n - Math.round(n)) > 0.001) {
      return sign + p + abs.toFixed(2).replace(/0$/, '') + s;
    }
    return sign + p + Math.round(abs).toLocaleString('en-PH') + s;
  }

  function niceMax(rawMax) {
    if (!rawMax || rawMax <= 0) return 10;
    const exp = Math.floor(Math.log10(rawMax));
    const base = Math.pow(10, exp);
    const frac = rawMax / base;
    let nice;
    if (frac <= 1) nice = 1;
    else if (frac <= 2) nice = 2;
    else if (frac <= 2.5) nice = 2.5;
    else if (frac <= 5) nice = 5;
    else nice = 10;
    return nice * base;
  }

  function computeYBounds(values, tightY) {
    const nums = values.filter((v) => Number.isFinite(v));
    if (!nums.length) return { minY: 0, maxY: 10 };
    const rawMin = Math.min(...nums);
    const rawMax = Math.max(...nums);

    if (!tightY || rawMin <= 0 || rawMax <= 0) {
      return { minY: 0, maxY: niceMax(rawMax || 10) };
    }

    if (Math.abs(rawMax - rawMin) < 0.0001) {
      // Single constant value or 1 point: frame symmetrically around the value
      const pad = Math.max(2, rawMax * 0.15);
      const minY = Math.max(0, Math.floor((rawMin - pad) / 2) * 2);
      const maxY = Math.ceil((rawMax + pad) / 2) * 2;
      return { minY, maxY: maxY > minY ? maxY : minY + 10 };
    }

    const span = rawMax - rawMin;
    const pad = Math.max(1, span * 0.22);
    const minY = Math.max(0, Math.floor((rawMin - pad) * 2) / 2);
    const maxY = Math.ceil((rawMax + pad) * 2) / 2;
    return { minY, maxY: maxY > minY ? maxY : minY + 4 };
  }

  function truncate(str, maxLen) {
    const s = String(str || '');
    return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
  }

  function getTooltipEl() {
    let tip = document.getElementById('chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'chart-tooltip';
      tip.className = 'chart-tooltip hidden';
      document.body.appendChild(tip);
    }
    if (!scrollHideBound) {
      scrollHideBound = true;
      window.addEventListener('scroll', hideTooltip, true);
    }
    return tip;
  }

  function showTooltip(ev, html) {
    if (!html) return;
    const tip = getTooltipEl();
    tip.innerHTML = html;
    tip.classList.remove('hidden');
    moveTooltip(ev);
  }

  function moveTooltip(ev) {
    const tip = getTooltipEl();
    if (tip.classList.contains('hidden')) return;
    const pad = 14;
    const margin = 10;
    const tipRect = tip.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 720;

    let left = ev.clientX + pad;
    let top = ev.clientY - tipRect.height - 12;

    if (left + tipRect.width > vw - margin) {
      left = ev.clientX - tipRect.width - pad;
    }
    if (left < margin) {
      left = margin;
    }
    if (top < margin) {
      top = ev.clientY + pad;
    }
    if (top + tipRect.height > vh - margin) {
      top = Math.max(margin, vh - tipRect.height - margin);
    }

    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
  }

  function hideTooltip() {
    const tip = document.getElementById('chart-tooltip');
    if (tip) tip.classList.add('hidden');
  }

  function bindHoverTooltips(root) {
    root.querySelectorAll('[data-tip]').forEach((node) => {
      node.addEventListener('mouseenter', (ev) => {
        showTooltip(ev, node.getAttribute('data-tip'));
      });
      node.addEventListener('mousemove', moveTooltip);
      node.addEventListener('mouseleave', hideTooltip);
    });
  }

  function renderSummaryHeader(opts) {
    if (!opts) return '';
    if (opts.summaryHtml) {
      return `<div class="chart-summary-bar">${opts.summaryHtml}</div>`;
    }
    if (opts.summary) {
      return `<div class="chart-summary-bar"><span>${esc(opts.summary)}</span></div>`;
    }
    return '';
  }

  /* ==========================================================================
     1. LINE / AREA CHART (Handles 0-point, 1-point, and multi-point cleanly!)
     KiloCharts.renderLineAreaChart(el, {
       labels, series: [{ name, values, color }],
       valuePrefix, valueSuffix, height, tightY, summary, summaryHtml
     })
     ========================================================================== */
  function renderLineAreaChart(containerEl, opts) {
    if (!containerEl) return;
    const labels = (opts && Array.isArray(opts.labels)) ? opts.labels : [];
    const series = (opts && Array.isArray(opts.series)) ? opts.series : [];
    const valuePrefix = (opts && opts.valuePrefix) || '';
    const valueSuffix = (opts && opts.valueSuffix) || '';
    const height = (opts && opts.height) || 240;
    const tightY = Boolean(opts && opts.tightY);

    if (!labels.length || !series.length) {
      containerEl.innerHTML = `<div class="chart-empty">${EMPTY_ICON}<div>No trend data available for the selected range.</div></div>`;
      return;
    }

    const allVals = [];
    series.forEach((s) => {
      (s.values || []).forEach((v) => {
        const n = Number(v);
        if (Number.isFinite(n)) allVals.push(n);
      });
    });

    const { minY, maxY } = computeYBounds(allVals, tightY);
    const ySpan = Math.max(0.0001, maxY - minY);
    const ticks = 4;

    // Estimate longest Y label so axis NEVER clips
    let maxTickChars = 5;
    for (let t = 0; t <= ticks; t++) {
      const val = minY + (ySpan / ticks) * t;
      const str = fmtCompactAxis(val, valuePrefix, valueSuffix);
      if (str.length > maxTickChars) maxTickChars = str.length;
    }

    const vbW = 680;
    const vbH = Math.max(200, height);
    const padL = Math.max(66, Math.min(108, maxTickChars * 7.2 + 18));
    const padR = 32;
    const padT = 26;
    const padB = 40;
    const plotW = vbW - padL - padR;
    const plotH = vbH - padT - padB;

    const xFor = (i) => {
      if (labels.length === 1) return padL + plotW / 2;
      return padL + (i / (labels.length - 1)) * plotW;
    };
    const yFor = (v) => {
      const clamped = Math.max(minY, Math.min(maxY, Number(v) || 0));
      return padT + plotH - ((clamped - minY) / ySpan) * plotH;
    };

    function buildSmoothPath(pts) {
      if (!pts.length) return '';
      if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cpx = ((p0.x + p1.x) / 2).toFixed(1);
        d += ` C ${cpx} ${p0.y.toFixed(1)}, ${cpx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
      }
      return d;
    }

    const uid = 'kbArea' + Math.random().toString(36).slice(2, 8);
    let defs = '';
    let gridSvg = '';
    let xLabelsSvg = '';
    let pathsSvg = '';
    let hoverColsSvg = '';

    for (let t = 0; t <= ticks; t++) {
      const val = minY + (ySpan / ticks) * t;
      const y = yFor(val);
      gridSvg += `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${vbW - padR}" y2="${y.toFixed(1)}"
              stroke="${t === 0 ? '#CBD5E1' : '#E2E8F0'}" stroke-width="1" ${t > 0 ? 'stroke-dasharray="3,3"' : ''} />
        <text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end"
              fill="#475569" font-size="11" font-weight="600" class="num">${esc(fmtCompactAxis(val, valuePrefix, valueSuffix))}</text>
      `;
    }

    // X-axis labels — avoid crowding and edge clipping
    const maxLabels = 7;
    const step = labels.length <= maxLabels ? 1 : Math.ceil(labels.length / maxLabels);
    labels.forEach((lbl, idx) => {
      const isLast = idx === labels.length - 1;
      if (idx % step !== 0 && !isLast) return;
      // Avoid crowding last label with previous drawn label
      if (isLast && labels.length > maxLabels && ((idx % step) !== 0) && (idx - Math.floor(idx / step) * step) < step * 0.45) {
        return;
      }
      const x = xFor(idx);
      const anchor = labels.length === 1
        ? 'middle'
        : idx === 0
          ? 'start'
          : isLast
            ? 'end'
            : 'middle';
      xLabelsSvg += `
        <text x="${x.toFixed(1)}" y="${vbH - 12}" text-anchor="${anchor}"
              fill="#475569" font-size="11" font-weight="500">${esc(truncate(lbl, 14))}</text>
      `;
    });

    const isSinglePoint = labels.length === 1;

    series.forEach((s, sIdx) => {
      const color = s.color || DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
      const gradId = `${uid}_${sIdx}`;
      defs += `
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0.01" />
        </linearGradient>
      `;

      const pts = labels.map((_, i) => ({
        x: xFor(i),
        y: yFor((s.values && s.values[i]) || 0),
        val: (s.values && s.values[i]) || 0
      }));

      if (isSinglePoint && pts.length === 1) {
        const p = pts[0];
        const valText = fmtVal(p.val, valuePrefix, valueSuffix);
        const pillW = Math.max(82, valText.length * 7.6 + 20);
        const pillY = Math.max(4, p.y - 34);
        // Clear horizontal dashed reference line + soft halo + centered node + readable value pill
        pathsSvg += `
          <line x1="${padL}" y1="${p.y.toFixed(1)}" x2="${vbW - padR}" y2="${p.y.toFixed(1)}"
                stroke="${color}" stroke-width="1.8" stroke-dasharray="6,4" opacity="0.72" />
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="12" fill="${color}" fill-opacity="0.16" />
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6" fill="#FFFFFF" stroke="${color}" stroke-width="3" />
          <rect x="${(p.x - pillW / 2).toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillW.toFixed(1)}" height="22" rx="11"
                fill="#1B365D" />
          <text x="${p.x.toFixed(1)}" y="${(pillY + 14.5).toFixed(1)}" text-anchor="middle"
                fill="#FFFFFF" font-size="11" font-weight="700" class="num">${esc(valText)}</text>
        `;
      } else {
        const linePath = buildSmoothPath(pts);
        if (pts.length > 1) {
          const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
          pathsSvg += `<path d="${areaPath}" fill="url(#${gradId})" />`;
        }
        pathsSvg += `<path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />`;

        pts.forEach((p, ptIdx) => {
          pathsSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#FFFFFF" stroke="${color}" stroke-width="2.3" />`;
          // Show crisp point value labels for compact single-series trends (e.g. Price History 2–6 points)
          if (series.length === 1 && pts.length <= 6) {
            const labelY = Math.max(14, p.y - 10);
            const anchor = ptIdx === 0 ? 'start' : ptIdx === pts.length - 1 ? 'end' : 'middle';
            pathsSvg += `
              <text x="${p.x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${anchor}"
                    fill="#1B365D" font-size="10.5" font-weight="700" class="num">${esc(fmtCompactAxis(p.val, valuePrefix, valueSuffix))}</text>
            `;
          }
        });
      }
    });

    // Invisible hover strips per x-index for smooth multi-series tooltips
    const colW = labels.length > 1 ? plotW / (labels.length - 1) : plotW;
    labels.forEach((lbl, idx) => {
      const cx = xFor(idx);
      const rx = Math.max(padL, cx - colW / 2);
      const rw = Math.min(vbW - padR - rx, colW);
      const rowsHtml = series.map((s, sIdx) => {
        const color = s.color || DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
        const v = (s.values && s.values[idx]) || 0;
        return `<div class="chart-tooltip-row">
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <span style="width:8px;height:8px;border-radius:2px;background:${color};display:inline-block;"></span>
            ${esc(s.name || 'Value')}
          </span>
          <strong class="num">${esc(fmtVal(v, valuePrefix, valueSuffix))}</strong>
        </div>`;
      }).join('');
      const tipHtml = `<div class="chart-tooltip-title">${esc(lbl)}</div>${rowsHtml}`;
      hoverColsSvg += `
        <rect x="${rx.toFixed(1)}" y="${padT}" width="${Math.max(16, rw).toFixed(1)}" height="${plotH}"
              fill="transparent" class="chart-hover-target" data-tip="${esc(tipHtml)}" />
      `;
    });

    const singleNoteHtml = isSinglePoint
      ? `<span class="text-xs text-muted" style="margin-left:auto;">Single recorded entry — dashed reference line shown</span>`
      : '';

    const legendHtml = series.length > 0 ? `
      <div class="chart-legend">
        ${series.map((s, sIdx) => {
          const color = s.color || DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
          return `<span class="chart-legend-item">
            <span class="chart-legend-swatch" style="background:${color}"></span>
            <span>${esc(s.name || ('Series ' + (sIdx + 1)))}</span>
          </span>`;
        }).join('')}
        ${singleNoteHtml}
      </div>
    ` : '';

    containerEl.innerHTML = `
      ${renderSummaryHeader(opts)}
      <div class="chart-svg-wrap">
        <svg viewBox="0 0 ${vbW} ${vbH}" class="chart-svg" role="img" aria-label="Trend Chart">
          <defs>${defs}</defs>
          ${gridSvg}
          ${xLabelsSvg}
          ${pathsSvg}
          ${hoverColsSvg}
        </svg>
        ${legendHtml}
      </div>
    `;
    bindHoverTooltips(containerEl);
  }

  /* ==========================================================================
     2. DONUT CHART
     KiloCharts.renderDonutChart(el, {
       items: [{ label, value, color }], centerLabel, centerValue,
       valuePrefix, valueSuffix, size, summary, summaryHtml
     })
     ========================================================================== */
  function renderDonutChart(containerEl, opts) {
    if (!containerEl) return;
    const rawItems = (opts && Array.isArray(opts.items)) ? opts.items : [];
    const valuePrefix = (opts && opts.valuePrefix) || '';
    const valueSuffix = (opts && opts.valueSuffix) || '';
    const size = (opts && opts.size) || 184;
    const centerLabel = (opts && opts.centerLabel) || 'Total';

    const items = rawItems.map((it, idx) => ({
      label: it.label || ('Item ' + (idx + 1)),
      value: Math.max(0, Number(it.value) || 0),
      color: it.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]
    }));

    const total = items.reduce((sum, it) => sum + it.value, 0);
    const centerValue = (opts && opts.centerValue !== undefined && opts.centerValue !== null)
      ? opts.centerValue
      : fmtCompactAxis(total, valuePrefix, valueSuffix);

    if (!items.length || total <= 0) {
      containerEl.innerHTML = `<div class="chart-empty">${EMPTY_ICON}<div>No distribution data available.</div></div>`;
      return;
    }

    const r = 68;
    const cx = 92;
    const cy = 92;
    const strokeW = 24;
    const circumference = 2 * Math.PI * r;

    let offset = 0;
    let arcsSvg = '';
    const itemTips = [];

    items.forEach((it) => {
      const frac = total > 0 ? it.value / total : 0;
      const pct = (frac * 100).toFixed(1);
      const tipHtml = `
        <div class="chart-tooltip-title">${esc(it.label)}</div>
        <div class="chart-tooltip-row">
          <span>Amount</span>
          <strong class="num">${esc(fmtVal(it.value, valuePrefix, valueSuffix))}</strong>
        </div>
        <div class="chart-tooltip-row">
          <span>Share</span>
          <strong class="num">${pct}%</strong>
        </div>
      `;
      itemTips.push({ it, pct, tipHtml });
      if (it.value <= 0) return;

      const segLen = frac * circumference;
      arcsSvg += `
        <circle cx="${cx}" cy="${cy}" r="${r}"
                fill="none"
                stroke="${it.color}"
                stroke-width="${strokeW}"
                stroke-dasharray="${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}"
                stroke-dashoffset="${(-offset).toFixed(2)}"
                transform="rotate(-90 ${cx} ${cy})"
                class="chart-hover-target"
                data-tip="${esc(tipHtml)}" />
      `;
      offset += segLen;
    });

    const centerValStr = String(centerValue);
    const centerFontSize = centerValStr.length > 10 ? 12 : centerValStr.length > 7 ? 14 : 16;

    const legendHtml = itemTips.map(({ it, pct, tipHtml }) => `
      <div class="donut-legend-row chart-hover-target" data-tip="${esc(tipHtml)}">
        <div class="donut-legend-left">
          <span class="chart-legend-swatch" style="background:${it.color}"></span>
          <span class="donut-legend-name" title="${esc(it.label)}">${esc(it.label)}</span>
        </div>
        <div class="donut-legend-right">
          <span class="donut-legend-val num">${esc(fmtVal(it.value, valuePrefix, valueSuffix))}</span>
          <span class="donut-legend-pct num">${pct}%</span>
        </div>
      </div>
    `).join('');

    containerEl.innerHTML = `
      ${renderSummaryHeader(opts)}
      <div class="donut-layout">
        <div class="donut-svg-box">
          <svg width="${size}" height="${size}" viewBox="0 0 184 184" class="chart-svg" style="width:${size}px;height:${size}px;" role="img" aria-label="Distribution Donut Chart">
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#E2E8F0" stroke-width="${strokeW}" />
            ${arcsSvg}
            <text x="${cx}" y="${cy - 5}" text-anchor="middle" fill="#475569" font-size="11" font-weight="600">${esc(truncate(centerLabel, 14))}</text>
            <text x="${cx}" y="${cy + 15}" text-anchor="middle" fill="#1B365D" font-size="${centerFontSize}" font-weight="800" class="num">${esc(centerValStr)}</text>
          </svg>
        </div>
        <div class="donut-legend-list">${legendHtml}</div>
      </div>
    `;
    bindHoverTooltips(containerEl);
  }

  /* ==========================================================================
     3. BAR CHART (Horizontal or Vertical + Optional Reorder/Credit Threshold)
     KiloCharts.renderBarChart(el, {
       items: [{ label, sublabel, value, threshold?, color? }],
       valueSuffix, valuePrefix, horizontal, height, summary, summaryHtml
     })
     ========================================================================== */
  function renderBarChart(containerEl, opts) {
    if (!containerEl) return;
    const rawItems = (opts && Array.isArray(opts.items)) ? opts.items : [];
    const valuePrefix = (opts && opts.valuePrefix) || '';
    const valueSuffix = (opts && opts.valueSuffix) || '';
    const horizontal = opts && opts.horizontal !== undefined ? Boolean(opts.horizontal) : true;

    if (!rawItems.length) {
      containerEl.innerHTML = `<div class="chart-empty">${EMPTY_ICON}<div>No comparison data available.</div></div>`;
      return;
    }

    const items = rawItems.map((it) => {
      const itemSuffixRaw = it.suffix !== undefined ? it.suffix : (it.unitLabel !== undefined ? it.unitLabel : valueSuffix);
      const itemSuffix = itemSuffixRaw
        ? ((itemSuffixRaw === 'kg' || itemSuffixRaw === 'pcs') ? ' ' + itemSuffixRaw : itemSuffixRaw)
        : '';
      return {
        label: it.label || '—',
        sublabel: it.sublabel || '',
        value: Math.max(0, Number(it.value) || 0),
        threshold: (it.threshold !== undefined && it.threshold !== null && it.threshold !== '')
          ? Number(it.threshold)
          : null,
        color: it.color || null,
        suffix: itemSuffix
      };
    });

    const uniqueSuffixes = new Set(items.map((it) => (it.suffix || '').trim()));
    const axisSuffix = uniqueSuffixes.size <= 1 ? (items[0]?.suffix || valueSuffix) : '';

    const hasThreshold = items.some((it) => it.threshold !== null && it.threshold > 0);
    let rawMax = 0;
    items.forEach((it) => {
      if (it.value > rawMax) rawMax = it.value;
      if (it.threshold !== null && it.threshold > rawMax) rawMax = it.threshold;
    });
    const maxVal = niceMax(rawMax || 10);

    if (horizontal) {
      const rowH = 42;
      const padL = 156;
      const padR = 96;
      const padT = 10;
      const padB = 30;
      const vbW = 680;
      const vbH = Math.max((opts && opts.height) || 200, padT + padB + items.length * rowH);
      const plotW = vbW - padL - padR;

      let gridSvg = '';
      for (let t = 0; t <= 4; t++) {
        const val = (maxVal / 4) * t;
        const x = padL + (val / maxVal) * plotW;
        gridSvg += `
          <line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${vbH - padB}"
                stroke="${t === 0 ? '#CBD5E1' : '#E2E8F0'}" stroke-width="1" ${t > 0 ? 'stroke-dasharray="3,3"' : ''} />
          <text x="${x.toFixed(1)}" y="${vbH - 9}" text-anchor="middle" fill="#475569" font-size="10.5" font-weight="600" class="num">${esc(fmtCompactAxis(val, valuePrefix, axisSuffix))}</text>
        `;
      }

      let barsSvg = '';
      items.forEach((it, idx) => {
        const yCenter = padT + idx * rowH + rowH / 2;
        const barH = 19;
        const barY = yCenter - barH / 2;
        const barW = Math.max(3, (it.value / maxVal) * plotW);
        const isPesoThreshold = valuePrefix === '₱';
        const isAlert = it.threshold !== null && (isPesoThreshold ? it.value > it.threshold : it.value <= it.threshold);
        const fillColor = it.color || (isAlert ? '#DC2626' : '#1B365D');

        const tipHtml = `
          <div class="chart-tooltip-title">${esc(it.label)}${it.sublabel ? ' · ' + esc(it.sublabel) : ''}</div>
          <div class="chart-tooltip-row">
            <span>${isPesoThreshold ? 'Amount' : 'Current Stock'}</span>
            <strong class="num">${esc(fmtVal(it.value, valuePrefix, it.suffix))}</strong>
          </div>
          ${it.threshold !== null ? `
            <div class="chart-tooltip-row">
              <span>${isPesoThreshold ? 'Credit Limit' : 'Reorder Level'}</span>
              <strong class="num">${esc(fmtVal(it.threshold, valuePrefix, it.suffix))}</strong>
            </div>
            <div class="chart-tooltip-row">
              <span>Status</span>
              <strong style="color:${isAlert ? '#FCA5A5' : '#86EFAC'}">${isPesoThreshold ? (isAlert ? 'Over Credit Limit' : 'Within Limit') : (isAlert ? 'Low Stock Alert' : 'Healthy Stock')}</strong>
            </div>
          ` : ''}
        `;

        // Label cleanly truncated on left; value cleanly positioned on right within generous padR
        const valStr = fmtCompactAxis(it.value, valuePrefix, it.suffix);
        barsSvg += `
          <text x="${padL - 10}" y="${(yCenter + (it.sublabel ? -2 : 4)).toFixed(1)}" text-anchor="end"
                fill="#0F172A" font-size="11.5" font-weight="700">${esc(truncate(it.label, 20))}</text>
          ${it.sublabel ? `<text x="${padL - 10}" y="${(yCenter + 11).toFixed(1)}" text-anchor="end" fill="#475569" font-size="10">${esc(truncate(it.sublabel, 23))}</text>` : ''}
          <rect x="${padL}" y="${barY.toFixed(1)}" width="${plotW}" height="${barH}" rx="4" fill="#EFF3F8" />
          <rect x="${padL}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH}" rx="4"
                fill="${fillColor}" class="chart-hover-target" data-tip="${esc(tipHtml)}" />
          <text x="${(padL + barW + 8).toFixed(1)}" y="${(yCenter + 4).toFixed(1)}"
                fill="${isAlert ? '#B91C1C' : '#1B365D'}" font-size="11" font-weight="700" class="num">${esc(valStr)}</text>
        `;

        if (it.threshold !== null && it.threshold > 0) {
          const tx = padL + (it.threshold / maxVal) * plotW;
          barsSvg += `
            <line x1="${tx.toFixed(1)}" y1="${(barY - 5).toFixed(1)}" x2="${tx.toFixed(1)}" y2="${(barY + barH + 5).toFixed(1)}"
                  stroke="#C86D1F" stroke-width="2.2" stroke-dasharray="3,2" />
          `;
        }
      });

      const isPesoBar = valuePrefix === '₱';
      const legendHtml = hasThreshold ? (isPesoBar ? `
        <div class="chart-legend">
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#1B365D"></span>Within Credit Limit</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#DC2626"></span>Over Credit Limit</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#C86D1F"></span>Dashed Line = Credit Limit</span>
        </div>
      ` : `
        <div class="chart-legend">
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#1B365D"></span>Healthy Stock</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#DC2626"></span>Low Stock (&le; Reorder)</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#C86D1F"></span>Dashed Line = Reorder Threshold</span>
        </div>
      `) : '';

      containerEl.innerHTML = `
        ${renderSummaryHeader(opts)}
        <div class="chart-svg-wrap">
          <svg viewBox="0 0 ${vbW} ${vbH}" class="chart-svg" role="img" aria-label="Horizontal Bar Chart">
            ${gridSvg}
            ${barsSvg}
          </svg>
          ${legendHtml}
        </div>
      `;
      bindHoverTooltips(containerEl);
      return;
    }

    // Vertical Bar Chart
    const vbW = 680;
    const vbH = Math.max(220, (opts && opts.height) || 245);
    const padL = 74;
    const padR = 20;
    const padT = 26;
    const padB = 46;
    const plotW = vbW - padL - padR;
    const plotH = vbH - padT - padB;

    let gridSvg = '';
    for (let t = 0; t <= 4; t++) {
      const val = (maxVal / 4) * t;
      const y = padT + plotH - (val / maxVal) * plotH;
      gridSvg += `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${vbW - padR}" y2="${y.toFixed(1)}"
              stroke="${t === 0 ? '#CBD5E1' : '#E2E8F0'}" stroke-width="1" ${t > 0 ? 'stroke-dasharray="3,3"' : ''} />
        <text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#475569" font-size="11" font-weight="600" class="num">${esc(fmtCompactAxis(val, valuePrefix, valueSuffix))}</text>
      `;
    }

    const slotW = plotW / items.length;
    const barW = Math.min(48, Math.max(16, slotW * 0.56));
    const maxChars = Math.max(8, Math.floor(slotW / 6.8));
    let barsSvg = '';

    items.forEach((it, idx) => {
      const cx = padL + idx * slotW + slotW / 2;
      const h = (it.value / maxVal) * plotH;
      const y = padT + plotH - h;
      const isLow = it.threshold !== null && it.value <= it.threshold;
      const fillColor = it.color || (isLow ? '#DC2626' : DEFAULT_PALETTE[idx % 2]);

      const tipHtml = `
        <div class="chart-tooltip-title">${esc(it.label)}</div>
        <div class="chart-tooltip-row">
          <span>Value</span>
          <strong class="num">${esc(fmtVal(it.value, valuePrefix, valueSuffix))}</strong>
        </div>
        ${it.threshold !== null ? `<div class="chart-tooltip-row"><span>Threshold</span><strong class="num">${esc(fmtVal(it.threshold, valuePrefix, valueSuffix))}</strong></div>` : ''}
      `;

      barsSvg += `
        <rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(3, h).toFixed(1)}" rx="4"
              fill="${fillColor}" class="chart-hover-target" data-tip="${esc(tipHtml)}" />
        ${items.length <= 8 ? `<text x="${cx.toFixed(1)}" y="${Math.max(14, y - 7).toFixed(1)}" text-anchor="middle" fill="#1B365D" font-size="10.5" font-weight="700" class="num">${esc(fmtCompactAxis(it.value, valuePrefix, valueSuffix))}</text>` : ''}
        <text x="${cx.toFixed(1)}" y="${vbH - 16}" text-anchor="middle" fill="#334155" font-size="11" font-weight="500">${esc(truncate(it.label, maxChars))}</text>
      `;

      if (it.threshold !== null && it.threshold > 0) {
        const ty = padT + plotH - (it.threshold / maxVal) * plotH;
        barsSvg += `
          <line x1="${(cx - barW / 2 - 4).toFixed(1)}" y1="${ty.toFixed(1)}" x2="${(cx + barW / 2 + 4).toFixed(1)}" y2="${ty.toFixed(1)}"
                stroke="#C86D1F" stroke-width="2" stroke-dasharray="3,2" />
        `;
      }
    });

    containerEl.innerHTML = `
      ${renderSummaryHeader(opts)}
      <div class="chart-svg-wrap">
        <svg viewBox="0 0 ${vbW} ${vbH}" class="chart-svg" role="img" aria-label="Vertical Bar Chart">
          ${gridSvg}
          ${barsSvg}
        </svg>
      </div>
    `;
    bindHoverTooltips(containerEl);
  }

  global.KiloCharts = {
    PALETTE: DEFAULT_PALETTE,
    renderLineAreaChart,
    renderDonutChart,
    renderBarChart
  };
})(window);
