(function () {
    'use strict';

    var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    document.addEventListener('DOMContentLoaded', function () {
        var urlParams = new URLSearchParams(window.location.search);
        var slug = urlParams.get('s');

        if (!slug || !UUID_RE.test(slug)) return;
        if (typeof QRCodeStyling === 'undefined') return;

        var container = document.getElementById('qr-container');
        if (!container) return;

        var qrUrl = window.location.origin + '/u.html?s=' + encodeURIComponent(slug);

        var qrCode = new QRCodeStyling({
            width: 600,
            height: 600,
            type: 'svg',
            data: qrUrl,
            image: '/img/logo-sq.svg',
            dotsOptions: { color: '#0052FF', type: 'rounded' },
            backgroundOptions: { color: '#ffffff' },
            imageOptions: { crossOrigin: 'anonymous', margin: 12, imageSize: 0.4 },
            cornersSquareOptions: { type: 'extra-rounded', color: '#0052FF' },
            qrOptions: { errorCorrectionLevel: 'H' }
        });

        qrCode.append(container);

        setTimeout(function () {
            var svg = container.querySelector('svg');
            if (svg) {
                svg.style.width = '100%';
                svg.style.height = 'auto';
            }
        }, 100);
    });
})();
