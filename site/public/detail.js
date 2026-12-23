"use strict";

// The full view of one watchlist item, opened by clicking its card. The
// address gets "#item/<id>", so the phone's back button closes the view.
// Everything shown comes from data.json; store text is inserted as text only.

const detail = {
  timezone: "America/New_York",
  items: new Map(),
  shownId: null,
  shownData: "",
  openedFromCard: false,
  resize: null,
};

function shortDate(iso, withYear = false) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: detail.timezone,
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(new Date(iso));
}

function dateRange(from, to) {
  const start = shortDate(from);
  const end = shortDate(to);
  return start === end ? start : `${start} – ${end}`;
}

function changeLabel(change, currency) {
  if (!change) {
    return "First check";
  }
  if (change.amount === 0) {
    return "No change";
  }
  const word = change.amount < 0 ? "Down" : "Up";
  return `${word} ${dollars(Math.abs(change.amount), currency)}`;
}

function totalCell(row) {
  const cell = element("td", "num");
  cell.append(element("span", "cell-main", dollars(row.landed, row.currency)));
  const note =
    row.shipping === null
      ? "+ shipping"
      : `${dollars(row.price, row.currency)} + ${dollars(row.shipping, row.currency)} ship`;
  cell.append(element("span", "cell-sub", note));
  return cell;
}

function whereCell(row, fallbackPart) {
  const cell = element("td");
  const main = element("span", "cell-main");
  main.append(storeLink({ store: row.store, url: row.url }));
  cell.append(main);
  const sub = [row.version, row.part || fallbackPart].filter(Boolean).join(" · ");
  if (sub) {
    cell.append(element("span", "cell-sub", sub));
  }
  return cell;
}

function dataTable(caption, headings, rows) {
  const wrap = element("div", "table-wrap");
  const table = element("table", "data-table");
  table.append(element("caption", "visually-hidden", caption));
  const head = table.createTHead().insertRow();
  for (const heading of headings) {
    const th = element("th", heading.numeric ? "num" : "", heading.label);
    th.scope = "col";
    head.append(th);
  }
  const body = table.createTBody();
  for (const cells of rows) {
    const row = body.insertRow();
    row.append(...cells);
  }
  wrap.append(table);
  return wrap;
}

function stockCell(row) {
  const cell = element("td");
  cell.append(stockBadge(row));
  return cell;
}

function statTile(label, value, sub) {
  const tile = element("div", "stat");
  tile.append(element("dt", "", label), element("dd", "stat-value", value));
  if (sub) {
    tile.append(element("dd", "stat-sub", sub));
  }
  return tile;
}

function detailSection(title, ...content) {
  const section = element("section", "detail-section");
  section.append(element("h3", "", title), ...content);
  return section;
}

/* ---------- Price chart ---------- */

const SVG_NS = "http://www.w3.org/2000/svg";

function svgNode(tag, attributes, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function niceStep(span) {
  const power = 10 ** Math.floor(Math.log10(span));
  const scaled = span / power;
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * power;
}

// A step line: a price holds until the check that changed it.
function drawTrend(host, points, currency, label) {
  const width = Math.max(240, host.clientWidth);
  const height = 190;
  const margin = { top: 14, right: 70, bottom: 26, left: 50 };
  const times = points.map((p) => Date.parse(p.at));
  const values = points.map((p) => p.landed);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = high > low ? (high - low) * 0.25 : Math.max(1, high * 0.05);
  const step = niceStep((high - low + 2 * pad) / 3);
  const bottom = Math.floor((low - pad) / step) * step;
  const top = Math.ceil((high + pad) / step) * step;
  const firstTime = times[0];
  const lastTime = times[times.length - 1];
  const x = (time) =>
    margin.left +
    ((time - firstTime) / (lastTime - firstTime)) * (width - margin.left - margin.right);
  const y = (value) =>
    margin.top +
    ((top - value) / (top - bottom)) * (height - margin.top - margin.bottom);

  const svg = svgNode("svg", {
    class: "trend",
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    tabindex: "0",
    "aria-label": `${label}: ${dollars(values[0], currency)} on ${shortDate(points[0].at)}, now ${dollars(values[values.length - 1], currency)}. Every value is in the table below. Use the arrow keys to step through the changes.`,
  });

  const decimals = step < 1 ? 2 : 0;
  for (let tick = bottom; tick <= top + step / 2; tick += step) {
    svg.append(
      svgNode("line", {
        class: "trend-grid",
        x1: margin.left,
        x2: width - margin.right,
        y1: y(tick),
        y2: y(tick),
      }),
      svgNode(
        "text",
        { class: "trend-label", x: margin.left - 8, y: y(tick) + 4, "text-anchor": "end" },
        `$${tick.toFixed(decimals)}`,
      ),
    );
  }
  svg.append(
    svgNode(
      "text",
      { class: "trend-label", x: margin.left, y: height - 6 },
      shortDate(points[0].at),
    ),
    svgNode(
      "text",
      { class: "trend-label", x: width - margin.right, y: height - 6, "text-anchor": "end" },
      shortDate(points[points.length - 1].at),
    ),
  );

  let path = `M ${x(times[0])} ${y(values[0])}`;
  for (let i = 1; i < points.length; i++) {
    path += ` H ${x(times[i])} V ${y(values[i])}`;
  }
  svg.append(svgNode("path", { class: "trend-line", d: path }));

  const endX = x(lastTime);
  const endY = y(values[values.length - 1]);
  svg.append(
    svgNode("circle", { class: "trend-dot", cx: endX, cy: endY, r: 5 }),
    svgNode(
      "text",
      { class: "trend-end", x: endX + 10, y: endY + 5 },
      dollars(values[values.length - 1], currency),
    ),
  );

  const cross = svgNode("line", {
    class: "trend-cross",
    y1: margin.top,
    y2: height - margin.bottom,
    visibility: "hidden",
  });
  const marker = svgNode("circle", { class: "trend-dot", r: 5, visibility: "hidden" });
  svg.append(cross, marker);

  const tip = element("div", "trend-tip");
  tip.hidden = true;
  let current = -1;

  function show(index) {
    current = index;
    const px = x(times[index]);
    const py = y(values[index]);
    for (const [name, value] of [
      ["x1", px],
      ["x2", px],
      ["visibility", "visible"],
    ]) {
      cross.setAttribute(name, value);
    }
    marker.setAttribute("cx", px);
    marker.setAttribute("cy", py);
    marker.setAttribute("visibility", "visible");
    tip.replaceChildren(
      element("strong", "", dollars(values[index], currency)),
      element("span", "", shortDate(points[index].at, true)),
      element("span", "", STOCK_LABELS[points[index].stock] || STOCK_LABELS.unknown),
    );
    tip.hidden = false;
    const room = width - tip.offsetWidth - 4;
    tip.style.left = `${Math.max(0, Math.min(px + 10, room))}px`;
    tip.style.top = `${Math.max(0, py - tip.offsetHeight - 8)}px`;
  }

  function hide() {
    current = -1;
    tip.hidden = true;
    cross.setAttribute("visibility", "hidden");
    marker.setAttribute("visibility", "hidden");
  }

  svg.addEventListener("pointermove", (event) => {
    const box = svg.getBoundingClientRect();
    const at = event.clientX - box.left;
    let nearest = 0;
    times.forEach((time, index) => {
      if (Math.abs(x(time) - at) < Math.abs(x(times[nearest]) - at)) {
        nearest = index;
      }
    });
    show(nearest);
  });
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }
    event.preventDefault();
    const move = event.key === "ArrowRight" ? 1 : -1;
    const start = current < 0 ? (move > 0 ? -1 : points.length) : current;
    show(Math.min(points.length - 1, Math.max(0, start + move)));
  });

  host.replaceChildren(svg, tip);
}

function trendSection(item, currency) {
  const { points, store, version } = item.trend;
  const label = [version, store].filter(Boolean).join(" at ");
  if (points.length < 2) {
    return element(
      "p",
      "muted small",
      "The chart starts once this exact version has been checked twice.",
    );
  }
  const wrap = element("div");
  wrap.append(element("p", "chart-title", `Price of ${label}`));
  const host = element("div", "trend-host");
  wrap.append(host);
  detail.resize?.disconnect();
  let lastWidth = 0;
  detail.resize = new ResizeObserver(() => {
    if (host.clientWidth && host.clientWidth !== lastWidth) {
      lastWidth = host.clientWidth;
      drawTrend(host, points, currency, `Price of ${label}`);
    }
  });
  detail.resize.observe(host);
  return wrap;
}

/* ---------- The view ---------- */

function renderDetail(item) {
  const body = $("detail-body");
  const best = item.options[0];
  const currency = best ? best.currency : "USD";

  const head = element("header", "detail-head");
  const titles = element("div");
  const title = element("h2", "detail-title", item.name);
  title.id = "detail-title";
  titles.append(title);
  if (item.brand) {
    titles.append(element("p", "item-meta", item.brand));
  }
  const close = element("button", "detail-close", "Close");
  close.type = "button";
  close.addEventListener("click", () => $("item-detail").close());
  head.append(titles, close);

  if (!best) {
    body.replaceChildren(head, element("p", "muted", "No price recorded yet."));
    return;
  }

  const hero = element("div", "detail-hero");
  const price = element("p", "item-price", dollars(best.landed, best.currency));
  price.append(
    element("span", "item-price-note", best.shipping === null ? "+ shipping" : "delivered"),
  );
  const where = element("p", "item-store");
  where.append(storeLink(best), " ", stockBadge(best));
  hero.append(price);
  const choice = choiceLabel(item);
  if (choice) {
    hero.append(element("p", "item-version", choice));
  }
  hero.append(where);

  const lowest = item.lowest_seen;
  const highest = item.highest_seen;
  const stats = element("dl", "stats");
  stats.append(
    statTile(
      "Lowest seen",
      lowest ? dollars(lowest.landed, currency) : "–",
      lowest ? `${shortDate(lowest.observed_at)} · ${lowest.store}` : "",
    ),
    statTile(
      "Highest seen",
      highest ? dollars(highest.landed, currency) : "–",
      highest ? `${shortDate(highest.observed_at)} · ${highest.store}` : "",
    ),
    statTile(
      "Price change",
      changeLabel(item.change, currency),
      item.change ? `Since ${shortDate(item.change.since)}` : "",
    ),
    statTile(
      "Tracking since",
      item.first_seen ? shortDate(item.first_seen, true) : "–",
      `${item.check_count} ${item.check_count === 1 ? "check" : "checks"}`,
    ),
  );
  if (item.target_price !== null) {
    stats.append(
      statTile(
        "Target",
        dollars(item.target_price, currency),
        item.at_target
          ? "At or below target"
          : `${dollars(best.landed - item.target_price, currency)} above`,
      ),
    );
  }

  const now = dataTable(
    "Latest price of every version at every store",
    [{ label: "Where" }, { label: "Total", numeric: true }, { label: "Stock" }],
    item.options.map((row) => [whereCell(row, item.mpn), totalCell(row), stockCell(row)]),
  );

  const past = dataTable(
    "Every recorded price, newest first. Checks with the same price and stock are merged.",
    [
      { label: "When" },
      { label: "Where" },
      { label: "Total", numeric: true },
      { label: "Stock" },
    ],
    item.history.map((row) => {
      const when = element("td", "when");
      when.append(
        element("span", "cell-main", dateRange(row.from, row.to)),
        element("span", "cell-sub", `${row.checks} ${row.checks === 1 ? "check" : "checks"}`),
      );
      return [when, whereCell(row, item.mpn), totalCell(row), stockCell(row)];
    }),
  );

  const facts = element("dl", "facts");
  const addFact = (label, value) => {
    if (value) {
      facts.append(element("dt", "", label), element("dd", "", value));
    }
  };
  addFact("Brand", item.brand);
  addFact("Part number", item.mpn);
  addFact(
    "Ships from",
    item.stores
      .filter((store) => store.ships_from)
      .map((store) => `${store.name}: ${store.ships_from}`)
      .join("; "),
  );
  addFact("Notes", item.notes);
  addFact("Last checked", timeAgo(best.observed_at));

  body.replaceChildren(
    head,
    hero,
    stats,
    detailSection("Prices right now", now),
    detailSection("Price history", trendSection(item, currency), past),
    detailSection("About this item", facts),
  );
}

function hashItemId() {
  const match = /^#item\/(.+)$/.exec(location.hash);
  if (!match) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function openItem(id) {
  detail.openedFromCard = true;
  location.hash = `item/${encodeURIComponent(id)}`;
}

// Make the dialog agree with the address and the newest data.
function syncDetail() {
  const dialog = $("item-detail");
  const id = hashItemId();
  const item = id === null ? undefined : detail.items.get(id);
  if (!item) {
    if (dialog.open) {
      dialog.close();
    }
    return;
  }
  const data = JSON.stringify(item);
  if (id !== detail.shownId || data !== detail.shownData) {
    detail.shownId = id;
    detail.shownData = data;
    renderDetail(item);
  }
  if (!dialog.open) {
    dialog.showModal();
    dialog.scrollTop = 0;
  }
}

function showItems(items) {
  detail.items = new Map(items.map((item) => [item.id, item]));
  if (hashItemId() !== null && !detail.items.has(hashItemId())) {
    // A saved link to an item no longer on the watchlist.
    history.replaceState(null, "", location.pathname + location.search);
  }
  syncDetail();
}

function setupDetail(timezone) {
  detail.timezone = timezone;
  const dialog = $("item-detail");
  window.addEventListener("hashchange", syncDetail);
  // A click on the dimmed area outside the panel lands on the dialog itself.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });
  dialog.addEventListener("close", () => {
    const closedId = detail.shownId;
    detail.shownId = null;
    detail.shownData = "";
    detail.resize?.disconnect();
    if (hashItemId() !== null) {
      if (detail.openedFromCard) {
        history.back();
      } else {
        history.replaceState(null, "", location.pathname + location.search);
      }
    }
    detail.openedFromCard = false;
    // The cards may have been redrawn while the view was open.
    for (const button of document.querySelectorAll(".item-open")) {
      if (button.dataset.itemId === closedId) {
        button.focus({ preventScroll: true });
      }
    }
  });
}
