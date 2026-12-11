// @ts-check
import { defineConfig } from 'astro/config';

import netlify from '@astrojs/netlify';

import vue from '@astrojs/vue';

import clerk from '@clerk/astro';

// https://astro.build/config
export default defineConfig({
  adapter: netlify(),
  integrations: [vue(), clerk({ signInUrl: '/login', afterSignOutUrl: '/' })],
  output: 'server',
});
