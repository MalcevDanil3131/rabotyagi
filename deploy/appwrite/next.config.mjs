export default {
  poweredByHeader: false,
  experimental: { cpus: 1 },
  async rewrites() {
    return [{ source: '/', destination: '/index.html' }];
  },
};
