export type MergeWork = { key: string; title: string; year: string };
export type MergeCandidate<T extends MergeWork> = { work: T; ms: number };
export type MergeGroup<T extends MergeWork, C extends MergeCandidate<T>> = {
    key: string;
    work: T;
    candidates: C[];
};

export function normalizeDramaTitle(title: string): string {
    return (title || '')
        .toLowerCase()
        .replace(/[\s·:：\-—_/\\()（）【】\[\]!！?？,，.。'"]/g, '');
}

/**
 * 同名 + 同年的保守合并键：年份缺失只和年份同样缺失的合并，
 * 避免把不同年份的同名作品（重制 / 续作 / 同名电影）误合到一起。
 */
export function dramaWorkIdentity(
    work: Pick<MergeWork, 'title' | 'year'>,
): string {
    const title = normalizeDramaTitle(work.title);
    if (!title) return '';
    return `${title}|${(work.year || '').trim()}`;
}

export function isSameDramaWork(
    a: Pick<MergeWork, 'title' | 'year'>,
    b: Pick<MergeWork, 'title' | 'year'>,
): boolean {
    const ka = dramaWorkIdentity(a);
    const kb = dramaWorkIdentity(b);
    return !!ka && ka === kb;
}

export function mergeCmsCandidates<
    T extends MergeWork,
    C extends MergeCandidate<T>,
>(candidates: C[]): MergeGroup<T, C>[] {
    const groups = new Map<string, MergeGroup<T, C>>();
    for (const cand of candidates) {
        const key =
            dramaWorkIdentity(cand.work) || `__unique__${cand.work.key}`;
        const existing = groups.get(key);
        if (!existing) {
            groups.set(key, {
                key,
                work: cand.work,
                candidates: [cand],
            });
            continue;
        }
        existing.candidates.push(cand);
        existing.candidates.sort((a, b) => a.ms - b.ms);
        existing.work = existing.candidates[0]!.work;
    }
    return [...groups.values()];
}
