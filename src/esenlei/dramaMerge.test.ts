import {
    dramaWorkIdentity,
    isSameDramaWork,
    mergeCmsCandidates,
    normalizeDramaTitle,
} from './dramaMerge';

import type { DramaWork } from './drama';

function work(
    overrides: Partial<DramaWork> &
        Pick<DramaWork, 'key' | 'sourceId' | 'id' | 'title'>,
): DramaWork {
    return {
        cover: '',
        author: '',
        durationSec: 0,
        play: 0,
        remarks: '',
        typeName: '',
        year: '',
        area: '',
        desc: '',
        ...overrides,
    };
}

describe('dramaMerge', () => {
    it('规范化标题忽略空格和标点', () => {
        expect(normalizeDramaTitle('  斗罗大陆：绝世唐门 ')).toBe(
            normalizeDramaTitle('斗罗大陆·绝世唐门'),
        );
    });

    it('同名同年视为同一作品；不同年或一边缺年不合并', () => {
        const a = work({
            key: 'a:1',
            sourceId: 'a',
            id: '1',
            title: '庆余年',
            year: '2019',
        });
        const b = work({
            key: 'b:2',
            sourceId: 'b',
            id: '2',
            title: '庆余年 ',
            year: '2019',
        });
        const c = work({
            key: 'c:3',
            sourceId: 'c',
            id: '3',
            title: '庆余年',
            year: '2024',
        });
        const d = work({ key: 'd:4', sourceId: 'd', id: '4', title: '庆余年' });
        expect(isSameDramaWork(a, b)).toBe(true);
        expect(isSameDramaWork(a, c)).toBe(false);
        expect(isSameDramaWork(a, d)).toBe(false);
        expect(dramaWorkIdentity(a)).toBe(dramaWorkIdentity(b));
    });

    it('空标题不参与合并', () => {
        const a = work({ key: 'a:1', sourceId: 'a', id: '1', title: '' });
        const b = work({ key: 'b:2', sourceId: 'b', id: '2', title: '' });
        expect(isSameDramaWork(a, b)).toBe(false);
    });

    it('合并候选并选响应最快的作为代表，保留全部来源', () => {
        const slow = work({
            key: 'slow:1',
            sourceId: 'slow',
            id: '1',
            title: '流浪地球2',
            year: '2023',
        });
        const fast = work({
            key: 'fast:1',
            sourceId: 'fast',
            id: '1',
            title: '流浪地球2',
            year: '2023',
        });
        const other = work({
            key: 'fast:2',
            sourceId: 'fast',
            id: '2',
            title: '流浪地球2',
            year: '2024',
        });
        const groups = mergeCmsCandidates([
            { sourceId: 'slow', sourceName: '慢源', work: slow, ms: 800 },
            { sourceId: 'fast', sourceName: '快源', work: fast, ms: 120 },
            { sourceId: 'fast', sourceName: '快源', work: other, ms: 120 },
        ]);
        expect(groups).toHaveLength(2);
        const merged = groups.find(g => g.candidates.length === 2)!;
        expect(merged.work.key).toBe('fast:1');
        expect(merged.candidates.map(c => c.sourceId)).toEqual([
            'fast',
            'slow',
        ]);
    });
});
