// S0018: fills the contents (#toc) and the list of figures (#lof) of a documentation page from its headings and figure captions.
// Every h1-h3 with a number ("2.1 ...") and every figure gets an id and a link; scripts/build-docs.mjs writes the page numbers
// into the `.pg[data-page]` cells after a first PDF pass. Figures are numbered "Obr. N" in document order.
(() => {
  const toc = document.getElementById('toc'), lof = document.getElementById('lof');
  const row = (cls, id, label) => {
    const li = document.createElement('li');
    li.className = cls;
    li.innerHTML = `<a href="#${id}"></a><span class="dots"></span><span class="pg" data-page="${id}"></span>`;
    li.firstChild.textContent = label;
    return li;
  };
  let n = 0;
  for (const fig of document.querySelectorAll('figure')) {
    const cap = fig.querySelector('figcaption');
    if (!cap) continue;
    n++;
    fig.id ||= `obr-${n}`;
    cap.textContent = `Obr. ${n} ${cap.textContent.trim()}`;
    lof?.append(row('l2', fig.id, cap.textContent));
  }
  for (const ref of document.querySelectorAll('[data-fig]')) {
    const fig = document.getElementById(ref.dataset.fig);
    const cap = fig?.querySelector('figcaption')?.textContent ?? '';
    ref.textContent = /^Obr\. \d+/.exec(cap)?.[0] ?? '?';
  }
  let k = 0;
  for (const h of document.querySelectorAll('h1, h2, h3')) {
    if (h.closest('.title-page') || h.dataset.notoc !== undefined) continue;
    h.id ||= `h-${++k}`;
    toc?.append(row(`l${h.tagName[1]}`, h.id, h.textContent));
  }
})();
