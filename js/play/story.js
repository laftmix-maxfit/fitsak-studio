// The Impossible CAPTCHA — the 1080x1920 story card, drawn on a canvas in the browser.
(function () {
  "use strict";
  // QR code (version 5, level L), one hex number per row, for the exact link
  // https://fitsak.com/play?utm_source=share&utm_medium=viral&utm_campaign=impossible_captcha
  // Regenerate it if the address changes: python3 -c "import segno; ..." (see AGENTS.md, "Impossible CAPTCHA")
  const QR = ("1fddf4af7f 105c4a4441 17566cb55d 175ae67e5d 17407cef5d 1053ca4941 1fd555557f 000938a600 19c21ff52f 0ab5f86336 15e72c266a 1f1a7cf47d 1cedcad2e5 1e9cfcab9e 1e7029fab0 139d1db5be 0dcac9d1e5 1d357c671e 047fed7270 070e8cf086 0ae1bbf3e7 0188d02d1a 0ef829f298 19996a9636 1a7acbe2e7 12ad3c8bb6 034bf5bbf4 053aaff216 18c5a8b1fc 0010f22f18 1fc031255c 10595df514 1752c9c5fc 1745306e63 1743e0bd60 1056bdb066 1fd1aac2b7").split(" ");
  const QR_SIZE = 37;
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const INK = "#111111", PAPER = "#F7F7F8", GREEN = "#16C784", RED = "#FF3B30", BLUE = "#345BFF";

  function box(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function text(g, str, x, y, size, weight, color, align, maxWidth) {
    let s = size;
    g.textAlign = align || "center";
    g.fillStyle = color;
    do { g.font = weight + " " + s + "px " + FONT; s -= 2; } while (maxWidth && s > 16 && g.measureText(str).width > maxWidth);
    g.fillText(str, x, y);
  }

  function brand(g, x, y, size, color) {
    g.textAlign = "left";
    g.fillStyle = color;
    g.font = "800 " + size + "px " + FONT;
    const w = g.measureText("Fitsak ").width;
    g.font = "400 " + size + "px " + FONT;
    const all = w + g.measureText("Studio").width;
    g.font = "800 " + size + "px " + FONT;
    g.fillText("Fitsak ", x - all / 2, y);
    g.font = "400 " + size + "px " + FONT;
    g.fillText("Studio", x - all / 2 + w, y);
  }

  // points: [{x, y}] in units of the drawing area (0..1); the line is scaled to sit inside the card
  function line(g, points, x, y, side, width, color) {
    g.save();
    g.lineWidth = width; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = color;
    g.beginPath();
    points.forEach((p, i) => {
      const px = x + p.x * side, py = y + p.y * side;
      if (!i) { g.moveTo(px, py); return; }
      const q = points[i - 1];
      g.quadraticCurveTo(x + q.x * side, y + q.y * side, (px + x + q.x * side) / 2, (py + y + q.y * side) / 2);
    });
    const last = points[points.length - 1];
    g.lineTo(x + last.x * side, y + last.y * side);
    g.stroke();
    g.restore();
  }

  /*
   * draw({ verdict: "human" | "bot", drawing, best, attempts, time, link })
   * The drawing is the player's best circle, never the winning gesture: the card must not give the solution away.
   */
  function draw(data) {
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1920;
    const g = c.getContext("2d");
    const human = data.verdict === "human";
    g.fillStyle = human ? GREEN : RED;
    g.fillRect(0, 0, 1080, 1920);

    // Instagram and TikTok cover about 200 px at the top and 280 px at the bottom, nothing important goes there
    brand(g, 540, 226, 40, INK);
    text(g, human ? "HUMAN VERIFIED" : "BOT DETECTED", 540, 372, 122, 800, INK, "center", 960);
    text(g, human ? "It took everything I had." : "Apparently I’m too perfect.", 540, 436, 42, 500, INK);

    // the evidence
    const X = 180, Y = 486, S = 720;
    g.save();
    g.shadowColor = "rgba(0,0,0,.18)"; g.shadowBlur = 60; g.shadowOffsetY = 24;
    box(g, X, Y, S, S, 56); g.fillStyle = PAPER; g.fill();
    g.restore();
    if (data.drawing && data.drawing.length > 2) {
      g.save();
      box(g, X, Y, S, S, 56); g.clip();
      line(g, data.drawing, X, Y, S, 16, human ? BLUE : INK);
      g.restore();
      // the figure sits in the middle of the circle and never touches the line
      const xs = data.drawing.map((p) => p.x), ys = data.drawing.map((p) => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const mx = X + ((x0 + x1) / 2) * S, my = Y + ((y0 + y1) / 2) * S;
      text(g, data.best, mx, my + 30, 128, 800, INK, "center", (x1 - x0) * S * 0.64);
      text(g, "best circle", mx, my + 80, 32, 500, INK, "center", (x1 - x0) * S * 0.6);
    } else {
      g.fillStyle = INK;
      [[250, 640, 580], [250, 720, 430], [250, 800, 520]].forEach((b) => g.fillRect(b[0], b[1], b[2], 52));
      text(g, "Drawing classified", 540, 1000, 58, 800, INK);
      text(g, "for the safety of circles everywhere", 540, 1056, 32, 500, INK);
    }

    // figures
    text(g, String(data.attempts), 340, 1312, 84, 800, INK);
    text(g, data.attempts === 1 ? "attempt" : "attempts", 340, 1358, 34, 500, INK);
    text(g, data.time, 740, 1312, 84, 800, INK);
    text(g, "of my life, gone", 740, 1358, 34, 500, INK);

    // challenge + QR
    box(g, 90, 1404, 900, 310, 56); g.fillStyle = INK; g.fill();
    const q = 270, qx = 110, qy = 1424, cell = 6, pad = (q - QR_SIZE * cell) / 2;
    box(g, qx, qy, q, q, 28); g.fillStyle = "#FFFFFF"; g.fill();
    g.fillStyle = "#000000";
    QR.forEach((hex, row) => {
      const bits = parseInt(hex, 16).toString(2).padStart(QR_SIZE, "0");
      for (let i = 0; i < QR_SIZE; i++) if (bits[i] === "1") g.fillRect(qx + pad + i * cell, qy + pad + row * cell, cell, cell);
    });
    text(g, "Are you really human?", 412, 1548, 56, 800, "#FFFFFF", "left", 545);
    text(g, data.link, 412, 1622, 46, 600, "#FFFFFF", "left", 545);
    return c;
  }

  function toBlob(canvas) {
    return new Promise((resolve) => {
      try { canvas.toBlob((b) => resolve(b), "image/png"); } catch (e) { resolve(null); }
    });
  }

  (window.FS_PLAY = window.FS_PLAY || {}).story = { draw, toBlob };
})();
