/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    user?: Models.User<Models.Preferences>;
  }
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
