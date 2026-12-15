import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import rawMembers from '../data/members.json';

export interface MemberInput {
  github: string;
  name?: string;
  role?: string;
  url?: string;
  avatar?: string;
}

export interface ResolvedMember {
  handle: string;
  label: string;
  role: string;
  url: string;
  avatar: string;
}

const CACHE_DIR = path.resolve(process.cwd(), '.astro/member-avatars');
const memoryCache = new Map<string, string>();

const parseHandle = (value: string): string =>
  value
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .replace(/\/.*$/, '');

async function fetchAvatarBuffer(handle: string): Promise<Buffer> {
  const url = `https://github.com/${encodeURIComponent(handle)}.png?size=160`;
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: { 'User-Agent': 'reelva-web-build' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 100) throw new Error('Empty avatar response');
      return buf;
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

async function getOptimizedAvatar(handle: string, customAvatar?: string): Promise<string> {
  if (customAvatar?.trim()) return customAvatar.trim();

  const key = handle.toLowerCase();
  const mem = memoryCache.get(key);
  if (mem) return mem;

  const cacheFile = path.join(CACHE_DIR, `${key}-160.webp`);

  // Reuse build/dev disk cache if already fetched & optimized
  try {
    const cached = await readFile(cacheFile);
    if (cached.length > 0) {
      const dataUri = `data:image/webp;base64,${cached.toString('base64')}`;
      memoryCache.set(key, dataUri);
      return dataUri;
    }
  } catch {
    // Cache miss -> fetch once from GitHub and optimize with sharp
  }

  try {
    const raw = await fetchAvatarBuffer(handle);
    const webp = await sharp(raw)
      .resize(160, 160, { fit: 'cover' })
      .webp({ quality: 84, effort: 6 })
      .toBuffer();

    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(cacheFile, webp);

    const dataUri = `data:image/webp;base64,${webp.toString('base64')}`;
    memoryCache.set(key, dataUri);
    return dataUri;
  } catch {
    // Fallback only if completely offline with no cache
    return `https://github.com/${handle}.png?size=160`;
  }
}

export async function resolveMembers(
  entries: Array<string | MemberInput> = rawMembers as Array<string | MemberInput>
): Promise<ResolvedMember[]> {
  const normalized = entries
    .map((entry) => {
      const item: MemberInput = typeof entry === 'string' ? { github: entry } : entry;
      const handle = parseHandle(item.github);
      if (!handle) return null;
      return { item, handle };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  return Promise.all(
    normalized.map(async ({ item, handle }) => ({
      handle,
      label: item.name?.trim() || handle,
      role: item.role?.trim() || '',
      url: item.url?.trim() || `https://github.com/${handle}`,
      avatar: await getOptimizedAvatar(handle, item.avatar),
    }))
  );
}
