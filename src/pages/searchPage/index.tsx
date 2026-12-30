/**
 * 搜索页壳：编辑态（输入 + 历史）↔ 结果态（真实结果列表）
 * 会话态用本页私有 atoms（store）；提交 = 存历史 + 落 submittedQuery + 转结果态
 */
import { useAtom } from 'jotai';
import { useCallback, useEffect, useState } from 'react';
import { Keyboard, View } from 'react-native';

import { AppBar } from '@/components/layout/AppBar';
import { Screen } from '@/components/layout/Screen';
import { Input } from '@/components/ui/Input';
import { useBackAction } from '@/hooks/useBackAction';
import { useT } from '@/i18n';
import { MusicBar } from '@/widgets/MusicBar';

import { SearchHistorySection } from './components/SearchHistorySection';
import { SearchResultsPane } from './components/SearchResultsPane';
import { addSearchHistory } from './lib/history';
import { draftQueryAtom, phaseAtom, submittedQueryAtom } from './store';

/** 搜索页 */
export default function SearchPage() {
    const t = useT();
    const back = useBackAction();
    const [kbHeight, setKbHeight] = useState(0);
    const [draftQuery, setDraftQuery] = useAtom(draftQueryAtom);
    const [phase, setPhase] = useAtom(phaseAtom);
    const [submittedQuery, setSubmittedQuery] = useAtom(submittedQueryAtom);

    // 键盘弹起时把整页底部垫高（播放条自带底部安全区，会再垫出一小段空隙），
    // 底部播放条就完整露在键盘上方；键盘收起后立刻回 0，避免键盘状态残留
    useEffect(() => {
        const show = Keyboard.addListener('keyboardDidShow', e => {
            setKbHeight(e.endCoordinates?.height ?? 0);
        });
        const hide = Keyboard.addListener('keyboardDidHide', () => setKbHeight(0));
        const willHide = Keyboard.addListener('keyboardWillHide', () => setKbHeight(0));
        return () => {
            show.remove();
            hide.remove();
            willHide.remove();
        };
    }, []);

    // 页面卸载时重置会话态，下次进入从空编辑态开始
    useEffect(
        () => () => {
            setDraftQuery('');
            setPhase('editing');
            setSubmittedQuery('');
        },
        [setDraftQuery, setPhase, setSubmittedQuery],
    );

    const submit = useCallback(
        (raw: string) => {
            const q = raw.trim();
            if (!q) {
                return;
            }
            addSearchHistory(q);
            setDraftQuery(q);
            setSubmittedQuery(q);
            setPhase('result');
            Keyboard.dismiss();
            setKbHeight(0);
        },
        [setDraftQuery, setSubmittedQuery, setPhase],
    );

    return (
        <Screen edges={[]}>
            {/* 键盘弹出时整页上顶：底部播放条始终露在键盘上方，不再被输入法遮住 */}
            <View style={{ flex: 1, paddingBottom: kbHeight }}>
                <AppBar
                    leading={back}
                    center={
                        <Input
                            value={draftQuery}
                            onChangeText={setDraftQuery}
                            onFocus={() => setPhase('editing')}
                            onClear={() => setPhase('editing')}
                            size="md"
                            leadingIcon="search"
                            clearable
                            autoFocus
                            returnKeyType="search"
                            onSubmitEditing={() => submit(draftQuery)}
                            placeholder={t('search.prompt')}
                            accessibilityLabel={t('search.a11y.searchField')}
                        />
                    }
                    actions={[
                        {
                            label: t('common.search'),
                            onPress: () => submit(draftQuery),
                            disabled: draftQuery.trim().length === 0,
                        },
                    ]}
                />
                <View style={{ flex: 1 }}>
                    {phase === 'editing' ? (
                        <SearchHistorySection onPick={submit} />
                    ) : (
                        <SearchResultsPane query={submittedQuery} />
                    )}
                </View>
                <MusicBar />
            </View>
        </Screen>
    );
}
