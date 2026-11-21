import type { MetadataRoute } from 'next';

/**
 * Web app manifest, served at /manifest.webmanifest: the name and the icons a phone uses when the app is added to the
 * home screen. The maskable icon keeps its picture inside the central 80% circle, which every launcher shape leaves whole
 *
 * @returns {MetadataRoute.Manifest}
 */
const manifest = (): MetadataRoute.Manifest => ({
  name: 'Manuals',
  short_name: 'Manuals',
  description: 'Ask a question about your manual: answers come only from the manual, with citations.',
  start_url: '/',
  display: 'standalone',
  background_color: '#fafafa',
  theme_color: '#0369a1',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ]
});

export default manifest;
