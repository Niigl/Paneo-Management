const tip = document.createElement('div');
Object.assign(tip.style, {
    position: 'fixed',
    zIndex: 99999,
    font: '11px monospace',
    color: 'white',
    background: 'rgba(0,0,0,0.85)',
    padding: '2px 6px',
    borderRadius: '3px',
    pointerEvents: 'none',
    display: 'none',
});
document.body.appendChild(tip);

const isOn = () => document.body.classList.contains('debug-outlines');

document.addEventListener('mouseover', (e) => {
    if (!isOn()) return;
    const el = e.target;
    const name = el.tagName.toLowerCase();
    const cls =
        typeof el.className === 'string' && el.className.trim()
            ? '.' + el.className.trim().split(/\s+/).join('.')
            : '';
    const { width, height } = el.getBoundingClientRect();
    tip.textContent = `${name}${cls}  ${Math.round(width)}×${Math.round(height)}`;
    tip.style.display = 'block';
});

document.addEventListener('mousemove', (e) => {
    tip.style.left = e.clientX + 12 + 'px';
    tip.style.top = e.clientY + 12 + 'px';
});

document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyD') {
        e.preventDefault();
        document.body.classList.toggle('debug-outlines');
        if (!isOn()) tip.style.display = 'none';
    }
});