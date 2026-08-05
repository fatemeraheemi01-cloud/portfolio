// Sidebar scroll-spy + mermaid init for the Farra OS architecture review report.
document.addEventListener('DOMContentLoaded', () => {
  const links = Array.from(document.querySelectorAll('.toc a[href^="#"]'));
  const targets = links
    .map(a => document.getElementById(a.getAttribute('href').slice(1)))
    .filter(Boolean);

  const setActive = (id) => {
    links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
  };

  if ('IntersectionObserver' in window && targets.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) setActive(e.target.id);
      });
    }, { rootMargin: '-10% 0px -75% 0px', threshold: 0 });
    targets.forEach(t => io.observe(t));
  }

  if (window.mermaid) {
    mermaid.initialize({
      startOnLoad: true,
      theme: 'base',
      themeVariables: {
        background: '#ffffff',
        primaryColor: '#eef4ff',
        primaryTextColor: 'rgba(0,0,0,0.85)',
        primaryBorderColor: 'rgb(13,111,255)',
        lineColor: 'rgba(0,0,0,0.35)',
        secondaryColor: '#f5f5f5',
        tertiaryColor: '#f9f9f9',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: '13px',
        noteBkgColor: '#fff7e6',
        noteBorderColor: 'rgb(255,141,40)',
      },
      flowchart: { curve: 'basis', htmlLabels: true },
      securityLevel: 'loose',
    });
  }
});
