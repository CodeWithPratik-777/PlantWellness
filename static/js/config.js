window.config = Object.freeze({
    frontend_url: window.location.origin,
    backendUrl: window.location.origin,
    assetUrl(path) {
        if (!path) return '';
        const value = String(path);
        if (/^https?:\/\//i.test(value)) return value;
        return value.startsWith('/') ? `${this.frontend_url}${encodeURI(value)}` : value;
    }
});
