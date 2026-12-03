(function () {
  'use strict';

  const canvas = document.getElementById('spotlight-canvas');
  if (!canvas) {
    return;
  }

  const ctx = canvas.getContext('2d');
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let targetX = -999;
  let targetY = -999;
  let currentX = -999;
  let currentY = -999;
  let currentAlpha = 0;
  let hoveredCard = null;
  let lastCard = null;
  let rafId = 0;

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function startLoop() {
    if (!rafId) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function renderFrame() {
    rafId = 0;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    if (motionQuery.matches) {
      return;
    }

    const activeCard = hoveredCard && hoveredCard.isConnected ? hoveredCard : null;
    const goalAlpha = activeCard ? 1 : 0;
    currentAlpha += (goalAlpha - currentAlpha) * 0.18;

    if (currentX < -500) {
      currentX = targetX;
      currentY = targetY;
    } else {
      currentX += (targetX - currentX) * 0.24;
      currentY += (targetY - currentY) * 0.24;
    }

    const drawTarget = activeCard || lastCard;
    if (drawTarget && drawTarget.isConnected && currentAlpha > 0.01) {
      const rect = drawTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const radius = drawTarget.classList.contains('modal-card') ? 24 : 20;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
        ctx.clip();

        const grad = ctx.createRadialGradient(currentX, currentY, 0, currentX, currentY, 340);
        grad.addColorStop(0, 'rgba(255, 255, 255, ' + (0.085 * currentAlpha).toFixed(4) + ')');
        grad.addColorStop(0.5, 'rgba(255, 255, 255, ' + (0.028 * currentAlpha).toFixed(4) + ')');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        ctx.fillStyle = grad;
        ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
        ctx.restore();
      }
    }

    const delta = Math.hypot(targetX - currentX, targetY - currentY) + Math.abs(goalAlpha - currentAlpha);
    if (delta > 0.015) {
      startLoop();
    }
  }

  window.addEventListener('resize', resizeCanvas);

  window.addEventListener('pointermove', (event) => {
    if (motionQuery.matches) {
      return;
    }
    targetX = event.clientX;
    targetY = event.clientY;
    const found = event.target instanceof Element
      ? event.target.closest('.tile-card, .pay-tile, .card, .spot-card, .ticket-item')
      : null;
    if (found) {
      lastCard = found;
    }
    hoveredCard = found;
    startLoop();
  }, { passive: true });

  window.addEventListener('mouseleave', () => {
    hoveredCard = null;
    startLoop();
  });

  resizeCanvas();
})();
