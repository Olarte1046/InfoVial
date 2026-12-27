(function () {
    'use strict';

    var savedTheme = null;

    try {
        savedTheme = localStorage.getItem('infovial_theme');
    } catch (err) {
        savedTheme = null;
    }

    if (savedTheme === 'dark' || savedTheme === 'light') {
        document.documentElement.setAttribute('data-theme', savedTheme);
        return;
    }

    var prefersDark =
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;

    document.documentElement.setAttribute(
        'data-theme',
        prefersDark ? 'dark' : 'light'
    );
})();
