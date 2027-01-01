import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from '../config.service';
import { absoluteApi } from '../team/ship-plan';
import { parseFileRef } from './handouts';
import { t } from '../i18n/i18n';
import './strings';

/** A table's own handout file as AOTM's API answers it (core/handout_views.py). */
export interface TableFile {
  id: string; ref: string; kind: 'image' | 'audio'; mime: string; size: number; width?: number | null; height?: number | null;
  title: string; made: string; url: string; expires: number;
  /** The master's only. */
  source?: string; origin?: string; text?: string; config?: string; shared?: { all: boolean; characters: string[] };
  existing?: boolean;
}

/** A reference made readable: the signed address (absolute), the kind, and when it stops working. */
export interface Resolved { url: string; kind: 'image' | 'audio'; mime: string; title: string; expires: number }

/**
 * A table's handout files on AOTM's API: the master uploads and gives them, everyone who may turns a
 * reference from the log into a short-lived signed address (kept until a minute before it expires,
 * so a page asking again gets the same address and the browser's cache works).
 */
@Injectable({ providedIn: 'root' })
export class HandoutFilesService {
  private cache = new Map<string, Promise<Resolved>>();
  private until = new Map<string, number>();

  constructor(private h: HttpClient, private config: ConfigService) {}

  private url(pid: string, rest = '') { return this.config.api(`parties/${encodeURIComponent(pid)}/handout-files${rest}`); }

  /**
   * Uploads and the files themselves go straight to the API's own origin (`filesApiUrl`: Netlify's
   * /api proxy cuts request bodies at about 10 MB), with the bearer token (the interceptor counts it
   * as our API) and no cookies; without it, through the proxy, files up to 9 MB.
   */
  private get filesBase(): string { return this.config.config.filesApiUrl || this.config.config.apiUrl; }
  get direct(): boolean { return !!this.config.config.filesApiUrl; }
  /** The largest file the page may send (bytes). */
  get maxUpload(): number { return this.direct ? 24 * 1024 * 1024 : 9 * 1024 * 1024; }

  /** An API address (`handout-files/…?e=&s=`) made absolute (on the files' API). */
  absolute(rel: string): string { return absoluteApi(this.filesBase, rel, window.location.origin); }

  list(pid: string): Promise<{ files: TableFile[] }> { return firstValueFrom(this.h.get<{ files: TableFile[] }>(this.url(pid))); }

  /** multipart/form-data: the file streams to the API (outside its 2.5 MB limit for the rest of a request). */
  upload(pid: string, file: Blob, name: string, o: { title?: string; text?: string; source?: string; origin?: string; config?: string } = {}): Promise<TableFile> {
    if (file.size > this.maxUpload) return Promise.reject(new Error(t('ho.tooBig', { mb: Math.round(this.maxUpload / (1024 * 1024)) })));
    const form = new FormData();
    form.append('file', file, name || 'handout');
    for (const [k, v] of Object.entries(o)) if (v) form.append(k, v);
    return firstValueFrom(this.h.post<TableFile>(absoluteApi(this.filesBase, `parties/${encodeURIComponent(pid)}/handout-files`, window.location.origin), form, { withCredentials: false }));
  }

  share(pid: string, fid: string, to: { all?: boolean; characters?: string[] }): Promise<TableFile> {
    return firstValueFrom(this.h.post<TableFile>(this.url(pid, `/${encodeURIComponent(fid)}/share`), to));
  }

  rename(pid: string, fid: string, title: string): Promise<TableFile> {
    return firstValueFrom(this.h.patch<TableFile>(this.url(pid, `/${encodeURIComponent(fid)}`), { title }));
  }

  /** The words that go with a file (a letter's text, a recording's transcript): kept for the master. */
  setText(pid: string, fid: string, text: string): Promise<TableFile> {
    return firstValueFrom(this.h.patch<TableFile>(this.url(pid, `/${encodeURIComponent(fid)}`), { text }));
  }

  remove(pid: string, fid: string): Promise<any> {
    this.cache.delete(`${pid}/${fid}`);
    return firstValueFrom(this.h.delete(this.url(pid, `/${encodeURIComponent(fid)}`)));
  }

  /** A signed address for an `aotm-file:` reference (or the http(s) address as it is). */
  resolve(ref: string): Promise<Resolved> {
    const f = parseFileRef(ref);
    if (!f) return Promise.resolve({ url: ref, kind: 'image', mime: '', title: '', expires: Number.MAX_SAFE_INTEGER });
    const key = `${f.party}/${f.file}`;
    const now = Date.now() / 1000;
    if (!this.cache.has(key) || (this.until.get(key) || 0) < now) {
      const p = firstValueFrom(this.h.get<TableFile>(this.url(f.party, `/${encodeURIComponent(f.file)}`))).then((x) => {
        this.until.set(key, x.expires - 60);
        return { url: this.absolute(x.url), kind: x.kind, mime: x.mime, title: x.title, expires: x.expires };
      });
      p.catch(() => this.cache.delete(key));
      this.cache.set(key, p);
      this.until.set(key, now + 30);
    }
    return this.cache.get(key)!;
  }

  /** What the API said was wrong (its words), for the page. */
  static why(e: any): string {
    return e?.error?.detail || e?.error?.message || e?.message || String(e || '');
  }
}

/** A file (or a blob) as a data URL, for the upload. */
export function dataUrlOf(f: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result || ''));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}
