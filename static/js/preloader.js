
(function () {
    'use strict';

    var finished = false;
    var fadeTimer = null;

    function configureStartupLoader(loader) {
        if (!loader) return;

        var styles = {
            position: 'fixed',
            top: '0',
            right: '0',
            bottom: '0',
            left: '0',
            width: '100vw',
            height: '100vh',
            minHeight: '100dvh',
            margin: '0',
            padding: '0',
            boxSizing: 'border-box',
            backgroundPosition: 'center center',
            backgroundRepeat: 'no-repeat',
            backgroundSize: 'clamp(72px, 7vw, 112px)',
            zIndex: '99999',
            pointerEvents: 'auto'
        };

        Object.keys(styles).forEach(function (property) {
            var cssProperty = property.replace(
                /[A-Z]/g,
                function (letter) {
                    return '-' + letter.toLowerCase();
                }
            );

            loader.style.setProperty(
                cssProperty,
                styles[property],
                'important'
            );
        });
    }

    function hideStartupLoader() {
        if (finished) return;
        finished = true;

        var loader = document.getElementById('loader');
        if (!loader) return;

        configureStartupLoader(loader);

        if (fadeTimer !== null) {
            window.clearTimeout(fadeTimer);
            fadeTimer = null;
        }

        loader.style.setProperty(
            'transition',
            'opacity 250ms ease',
            'important'
        );
        loader.style.setProperty('opacity', '0', 'important');

        window.setTimeout(function () {
            loader.style.setProperty('display', 'none', 'important');
            loader.style.setProperty('visibility', 'hidden', 'important');
            loader.setAttribute('aria-hidden', 'true');
        }, 280);
    }

    function startStartupLoaderDismissal() {
        configureStartupLoader(
            document.getElementById('loader')
        );

        fadeTimer = window.setTimeout(
            hideStartupLoader,
            350
        );
    }

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            startStartupLoaderDismissal,
            { once: true }
        );
    } else {
        startStartupLoaderDismissal();
    }

    window.setTimeout(hideStartupLoader, 2500);
})();
