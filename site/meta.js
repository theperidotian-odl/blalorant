// Meta: the comps for every map (the Command Center's Comps tab), five agents each in their colours. Agents only.
(function () {
  "use strict";
  var C = window.Common, esc = C.esc, view = document.getElementById("view");
  function render(d) {
    var maps = (d && d.maps) || [], comps = (d && d.comps) || [];
    if (!comps.length) { view.innerHTML = '<h2>Meta</h2><p class="muted">No comps yet.</p>'; return; }
    var meta = (d.agents || []).map(function (a) { return C.agentChip(a); }).join(" ");
    view.innerHTML = "<h2>Meta</h2>" +
      '<p class="muted">The team comps played on each map. Every team plays the comp its players fit best.</p>' +
      (meta ? '<section class="mt-all"><h3>Agents in the meta</h3><div class="mt-chips">' + meta + "</div></section>" : "") +
      '<div class="mt-maps">' + maps.map(function (m) {
        var cs = comps.filter(function (c) { return c.map === m; });
        return '<section class="mt-map"><h3>' + esc(m) + "</h3>" + cs.map(function (c) {
          return '<div class="mt-comp"><span class="mt-name">' + esc(c.name) + '</span><div class="mt-chips">' + c.agents.map(function (a) { return C.agentChip(a); }).join("") + "</div></div>";
        }).join("") + "</section>";
      }).join("") + "</div>";
  }
  window.Brand.ready.then(function () { return C.getJson("meta.json"); }).then(render);
})();
