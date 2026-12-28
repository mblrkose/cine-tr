/**
 * loader.ts — anthology provider paketlerini (providers/<id>.js) tarayici
 * icinde calistirilabilir CommonJS benzeri modullere cevirir.
 *
 * Paketler `require("fs"|"path"|"cheerio-without-node-native")` cagirir ve
 * `module.exports = wrapAll(...)` yapar. Burada kucuk bir `require` shimi
 * saglanir: cheerio gercek paketten gelir, fs/path bos nesnedir.
 */
import * as cheerio from 'cheerio'

type AnyFn = (...args: unknown[]) => unknown

export interface ProviderModule {
  getStreams?: AnyFn
  getCatalog?: AnyFn
  getMeta?: AnyFn
  getSubtitles?: AnyFn
  [k: string]: unknown
}

interface ModuleShim {
  exports: Record<string, unknown>
}

function makeRequire(): (name: string) => unknown {
  return (name: string) => {
    if (name === 'cheerio-without-node-native' || name === 'cheerio') {
      // anthology paketleri cheerio loader'ini default import gibi kullanir
      return (cheerio as unknown as { default?: unknown }).default ?? cheerio
    }
    if (name === 'fs' || name === 'path' || name === 'http' || name === 'https') {
      // tarayicida dosya sistemi / node http yok; paketler `typeof fs` kontrolleriyle atlar
      return { existsSync: () => false, readFileSync: () => '' }
    }
    throw new Error(`require(${name}) desteklenmiyor`)
  }
}

/** Paket kaynagini alip `module.exports` nesnesini dondurur */
export function evalProviderModule(source: string, id: string): ProviderModule {
  const module: ModuleShim = { exports: {} }
  const exports = module.exports
  // Provider kaynagi zaten CommonJS; Function ile izole bir kapsamda calistir.
  // `this` = window benzeri global, `globalThis` ayni kalir (getStreams global atamasi icin).
  const fn = new Function(
    'module',
    'exports',
    'require',
    '__dirname',
    '__filename',
    `"use strict";\n${source}\n//# sourceURL=cinetr-provider-${id}.js`,
  ) as (m: ModuleShim, e: Record<string, unknown>, r: (n: string) => unknown, d: string, f: string) => void
  fn(module, exports, makeRequire(), `/providers/${id}`, `/providers/${id}.js`)
  return module.exports as ProviderModule
}
