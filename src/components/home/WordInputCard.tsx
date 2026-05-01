'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PenTool, Sparkles, Globe } from 'lucide-react';
import { useTheme } from '@wrksz/themes/client';
import type { WordResult, ReviewGroup } from '@/types/api';
import { saveToStorage, loadFromStorage } from '@/lib/storage';
import { useAnalytics } from '@/lib/analytics';
import { isSentence } from '@/lib/sentenceDetector';

interface WordInputCardProps {
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
  showPos: boolean;
  showExample: boolean;
  groups: ReviewGroup[];
  selectedTargetGroupId: string;
  setSelectedTargetGroupId: (id: string) => void;
  results: WordResult[];
  setResults: (results: WordResult[] | ((prev: WordResult[]) => WordResult[])) => void;
  wordsInput: string;
  setWordsInput: (input: string | ((prev: string) => string)) => void;
}

export function WordInputCard({
  isLoading,
  setIsLoading,
  showPos,
  showExample,
  groups,
  selectedTargetGroupId,
  setSelectedTargetGroupId,
  results,
  setResults,
  wordsInput,
  setWordsInput,
}: WordInputCardProps) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [rawStreamText, setRawStreamText] = useState('');
  const [pendingWords, setPendingWords] = useState<string[]>([]);
  const [completedCount, setCompletedCount] = useState(0);
  const [inputStatus, setInputStatus] = useState<{ type: 'normal' | 'non-english' | 'sentence'; message: string }>({ type: 'normal', message: '' });
  
  useEffect(() => {
    setMounted(true);
  }, []);
  
  const isDark = resolvedTheme === 'dark';
  const abortControllerRef = useRef<AbortController | null>(null);
  const animatedWordsRef = useRef<Set<string>>(new Set());
  const { trackTranslate } = useAnalytics();

  useEffect(() => {
    const savedWordsInput = loadFromStorage<string>('vocab_wordsInput', '');
    const savedResults = loadFromStorage<WordResult[]>('vocab_results', []);
    if (savedWordsInput) setWordsInput(savedWordsInput);
    if (savedResults.length > 0) setResults(savedResults);
  }, []);

  useEffect(() => {
    saveToStorage('vocab_wordsInput', wordsInput);
  }, [wordsInput]);

  useEffect(() => {
    const trimmedInput = wordsInput.trim();
    if (!trimmedInput) {
      setInputStatus({ type: 'normal', message: '' });
      return;
    }

    const lines = trimmedInput.split('\n').filter(line => line.trim());
    
    setInputStatus({ type: 'normal', message: '' });
  }, [wordsInput]);
  useEffect(() => {
    saveToStorage('vocab_results', results);
  }, [results]);
  const requestTranslate = async (payload: {
    words: string[];
    options: { showPos: boolean; showExample: boolean };
    targetGroupId: string | null;
  }, retryCount = 0): Promise<Response> => {
    const maxRetries = 2;
    try {
      return await fetch('/api/translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: abortControllerRef.current?.signal,
      });
    } catch (error: unknown) {
      const err = error as Error;
      const shouldRetry = (err.name === 'TypeError' && /fetch/i.test(err.message || ''))
        || (err.name === 'AbortError' && retryCount === 0);
      if (!shouldRetry || retryCount >= maxRetries) throw error;

      await new Promise(resolve => setTimeout(resolve, 1000 * (retryCount + 1)));
      return requestTranslate(payload, retryCount + 1);
    }
  };

  const handleProcess = async () => {
    if (isLoading) return;
    if (!wordsInput.trim()) return;

    const words = wordsInput
      .split('\n')
      .map((w) => w.trim().replace(/\s+/g, ' '))
      .filter((w) => w.length > 0);

    if (words.length > 50) {
      alert('单次最多翻译 50 个单词/短语，请减少输入数量后重试。');
      return;
    }

    setIsLoading(true);
    setResults([]);
    setRawStreamText('');
    setCompletedCount(0);
    setPendingWords(words);
    animatedWordsRef.current.clear();

    const fixedResults: WordResult[] = [];
    const normalWords: string[] = [];

    for (const word of words) {
      let isNonEnglish = /[^\x00-\x7F]/.test(word);
      let isSent = isSentence(word);

      if (isNonEnglish) {
        fixedResults.push({
          word: word,
          phonetic: '',
          pos: '非英文',
          translation: '检测到非英文字符，请输入英文单词或短语。',
          example: '',
          exampleTranslation: '',
        });
      } else if (isSent) {
        fixedResults.push({
          word: word,
          phonetic: '',
          pos: '句子',
          translation: '检测到句子输入，仅翻译模式请使用下方的 Translate Only 功能。',
          example: '',
          exampleTranslation: '',
        });
      } else {
        normalWords.push(word);
      }
    }

    setPendingWords(words);
    
    const fixedResultsMap = new Map<string, WordResult>();
    fixedResults.forEach(result => {
      fixedResultsMap.set(result.word.toLowerCase(), result);
    });

    const initialResults: WordResult[] = [];
    words.forEach(word => {
      const fixedResult = fixedResultsMap.get(word.toLowerCase());
      if (fixedResult) {
        initialResults.push(fixedResult);
      }
    });

    if (initialResults.length > 0) {
      setResults(initialResults);
      setPendingWords(prev => prev.filter(w => !fixedResultsMap.has(w.toLowerCase())));
      setCompletedCount(initialResults.length);
    }

    if (normalWords.length === 0) {
      setWordsInput('');
      trackTranslate(words.length, false);
      setIsLoading(false);
      return;
    }

    try {

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const timeoutId = setTimeout(() => controller.abort(), 120000);

      const response = await requestTranslate({
        words: normalWords,
        options: {
          showPos,
          showExample,
        },
        targetGroupId: selectedTargetGroupId === 'none' ? null : selectedTargetGroupId,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `翻译请求失败 ${response.statusText}`);
      }

      if (!response.body) throw new Error('ReadableStream not supported in this browser.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let done = false;
      let accumulatedText = '';
      let lastValidParsedData: { results?: WordResult[] } | null = null;

      while (!done) {
        const { value, done: doneReading } = await reader.read();
        done = doneReading;
        if (value) {
          const chunkValue = decoder.decode(value, { stream: true });
          accumulatedText += chunkValue;
          setRawStreamText(accumulatedText);

          const jsonBlocks = accumulatedText.split('\n\n').filter((b) => b.trim());

          let parsedData: { results?: WordResult[] } | null = null;
          let currentAiBlock = jsonBlocks[jsonBlocks.length - 1] || '';

          let cleanText = currentAiBlock.trim();
          if (cleanText.startsWith('```json')) {
            cleanText = cleanText.substring(7);
          }
          if (cleanText.startsWith('```')) {
            cleanText = cleanText.substring(3);
          }
          if (cleanText.endsWith('```')) {
            cleanText = cleanText.substring(0, cleanText.length - 3);
          }
          cleanText = cleanText.trim();

          let jsonToParse = cleanText;
          parsedData = null;

          try {
            parsedData = JSON.parse(jsonToParse);
          } catch (e) {
            try {
              if (jsonToParse.startsWith('{') && !jsonToParse.endsWith('}')) {
                if (jsonToParse.includes('"results": [')) {
                  if (!jsonToParse.trim().endsWith(']')) {
                    const lastBrace = jsonToParse.lastIndexOf('}');
                    if (lastBrace > jsonToParse.indexOf('[')) {
                      jsonToParse = jsonToParse.substring(0, lastBrace + 1) + ']}';
                    } else {
                      jsonToParse += ']}';
                    }
                  } else {
                    jsonToParse += '}';
                  }
                }
              }
              parsedData = JSON.parse(jsonToParse);
            } catch (err2) {
              continue;
            }
          }

          if (parsedData && parsedData.results && Array.isArray(parsedData.results)) {
            lastValidParsedData = parsedData;
            const aiResults = parsedData.results.filter((item) => item && item.word);
            
            const resultMap = new Map<string, WordResult>();
            aiResults.forEach(result => {
              resultMap.set(result.word.toLowerCase(), result);
            });
            
            const newResults: WordResult[] = [];
            const wordsToRemove: string[] = [];
            
            for (const word of words) {
              const normalizedWord = word.toLowerCase();
              if (resultMap.has(normalizedWord) && !animatedWordsRef.current.has(normalizedWord)) {
                const result = resultMap.get(normalizedWord)!;
                animatedWordsRef.current.add(normalizedWord);
                newResults.push(result);
                wordsToRemove.push(word);
              }
            }
            
            if (newResults.length > 0) {
              setPendingWords(prev => prev.filter(w => !wordsToRemove.includes(w)));
              
              setResults(prev => {
                const mergedMap = new Map<string, WordResult>();
                prev.forEach((p) => mergedMap.set(p.word.toLowerCase(), p));
                newResults.forEach(result => {
                  mergedMap.set(result.word.toLowerCase(), result);
                });
                
                const orderedResults: WordResult[] = [];
                words.forEach(word => {
                  const wordLower = word.toLowerCase();
                  if (mergedMap.has(wordLower)) {
                    orderedResults.push(mergedMap.get(wordLower)!);
                  }
                });
                
                mergedMap.forEach((result, key) => {
                  if (!words.some(word => word.toLowerCase() === key)) {
                    orderedResults.push(result);
                  }
                });
                
                return orderedResults;
              });
              
              setCompletedCount(prev => prev + newResults.length);
            }
          }
        }
      }

      console.log('=== STREAM END ===');
      console.log('Accumulated Raw Text:', accumulatedText);
      console.log('Last Valid Parsed Data:', lastValidParsedData);

      let finalResults: WordResult[] = [];
      try {
        const jsonBlocks = accumulatedText.split('\n\n').filter((b) => b.trim());

        for (const block of jsonBlocks) {
          let finalText = block.trim();
          const startIdx = finalText.indexOf('{');
          const endIdx = finalText.lastIndexOf('}');
          if (startIdx !== -1 && endIdx !== -1) {
            finalText = finalText.substring(startIdx, endIdx + 1);
          }

          try {
            const parsed = JSON.parse(finalText);
            if (parsed && parsed.results && Array.isArray(parsed.results)) {
              finalResults = [...finalResults, ...parsed.results];
            }
          } catch (innerE) {
            console.warn('Failed to parse one of the blocks:', finalText);
          }
        }
        
        if (finalResults.length === 0 && lastValidParsedData?.results) {
          console.log('Using lastValidParsedData as fallback');
          finalResults = lastValidParsedData.results;
        }
      } catch (e) {
        console.warn('Final JSON parse failed overall.');
        if (lastValidParsedData && lastValidParsedData.results) {
          finalResults = lastValidParsedData.results;
        }
      }

      console.log('finalResults after parsing:', finalResults);

      const normalizeCase = (text: string): string => {
        const specialCases = [
          /^[A-Z0-9]+$/,
          /^[A-Z][a-z]+(?:[A-Z][a-z]+)*$/,
          'AI', 'API', 'CSS', 'HTML', 'HTTP', 'HTTPS', 'JSON', 'JS', 'TS', 'UI', 'UX',
          'Google', 'Microsoft', 'Apple', 'Amazon', 'Facebook', 'Twitter', 'GitHub',
          'React', 'Next.js', 'Node.js', 'JavaScript', 'TypeScript'
        ];

        for (const casePattern of specialCases) {
          if (typeof casePattern === 'string' && text === casePattern) {
            return text;
          } else if (casePattern instanceof RegExp && casePattern.test(text)) {
            return text;
          }
        }

        return text.toLowerCase();
      };

      const normalize = (s: string) => normalizeCase(s).trim().replace(/\s+/g, ' ');
      
      const finalMergedData: WordResult[] = [...finalResults];
      
      const actualWords = finalMergedData.map((r: WordResult) => normalize(r.word));
      const missingWords = normalWords.filter((w) => !actualWords.includes(normalize(w)));

      if (missingWords.length > 0) {
        const profanityRegex = /f\*\*k|fuck|shit|bitch|asshole|cunt|slut|dick|pussy/i;

        const filterNotices = missingWords.map((word) => {
          if (profanityRegex.test(word)) {
            return {
              word: word,
              phonetic: '',
              pos: '敏感词',
              translation: '检测到敏感词汇，已被过滤。',
              example: '',
              exampleTranslation: '',
            };
          } else {
            return {
              word: word,
              phonetic: '',
              pos: '未收录',
              translation: '该词暂未被AI识别，请检查拼写或稍后重试。',
              example: '',
              exampleTranslation: '',
            };
          }
        });
        finalMergedData.push(...filterNotices);
      }

      const allResults = [...fixedResults, ...finalMergedData];
      
      const seen = new Set<string>();
      const uniqueResults = allResults.filter(item => {
        const normalizedWord = normalize(item.word);
        if (seen.has(normalizedWord)) {
          return false;
        }
        seen.add(normalizedWord);
        return true;
      });
      
      const inputOrderMap = new Map<string, number>();
      words.forEach((word, index) => {
        inputOrderMap.set(normalize(word), index);
      });
      
      const orderedResults: WordResult[] = [];
      const resultMap = new Map<string, WordResult>();
      
      uniqueResults.forEach(result => {
        resultMap.set(normalize(result.word), result);
      });
      
      words.forEach(word => {
        const normalizedWord = normalize(word);
        if (resultMap.has(normalizedWord)) {
          orderedResults.push(resultMap.get(normalizedWord)!);
          resultMap.delete(normalizedWord);
        }
      });
      
      resultMap.forEach(result => {
        orderedResults.push(result);
      });
      
      setResults(orderedResults);

      setWordsInput((prevInput) => {
        const lines = prevInput.split('\n');
        const normalizedWords = orderedResults.map(res => normalize(res.word));
        const filteredLines = lines.filter(line => {
          const normalizedLine = normalize(line);
          return normalizedLine === '' || !normalizedWords.includes(normalizedLine);
        });
        return filteredLines.join('\n');
      });

      const wordsToSave = finalMergedData.filter(
        (item: WordResult) =>
          item.pos !== '非英文' &&
          item.pos !== '敏感词' &&
          item.pos !== '未收录' &&
          item.pos !== '句子' &&
          item.pos !== '短句/短语' &&
          !(item.translation && item.translation.includes('检测到非英文字符')) &&
          !(item.translation && item.translation.includes('Translate Only')) &&
          !(item.translation && item.translation.includes('检测到敏感词汇'))
      );

      console.log('=== SYNC DEBUG ===');
      console.log('finalMergedData:', finalMergedData);
      console.log('wordsToSave:', wordsToSave);

      if (wordsToSave.length > 0) {
        console.log('Calling /api/sync with:', { results: wordsToSave });
        fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ results: wordsToSave }),
        })
          .then(res => res.json())
          .then(data => console.log('Sync response:', data))
          .catch((err) => console.error('Silent sync failed:', err));
      } else {
        console.log('No words to save');
      }

      trackTranslate(words.length, false);
      setPendingWords([]);
      setCompletedCount(orderedResults.length);
    } catch (error: unknown) {
      const err = error as Error & { name?: string };
      if (err.name === 'AbortError') {
        alert('翻译请求超时，请检查网络连接后重试。可能是网络不稳定或服务器响应时间过长。');
      } else if (err.name === 'TypeError' && /fetch/i.test(err.message || '')) {
        alert('网络连接失败：无法连接到服务器\n\n💡 建议：请检查网络连接或刷新页面后重试');
      } else {
        alert(err.message || '翻译请求失败，请稍后重试');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleProcess();
    }
  };


  return (
    <Card className="border-2 shadow-sm">
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-start justify-between space-y-3 sm:space-y-0">
        <div>
          <CardTitle className="text-base sm:text-lg flex items-center gap-2">
            <PenTool className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
            智能翻译与生词收录
          </CardTitle>
          <CardDescription className="mt-1.5 text-xs sm:text-sm">
            输入英文单词或短语，AI 自动翻译并收录到生词本。支持批量输入，每行一个。
          </CardDescription>
        </div>
        <div className="w-full sm:w-auto">
          <div className="flex flex-wrap items-center gap-2">
            {groups.length > 0 && (
              <Select value={selectedTargetGroupId} onValueChange={setSelectedTargetGroupId}>
                <SelectTrigger className="w-[130px] sm:w-[140px] h-8 text-xs bg-muted/30" aria-label="选择目标分组">
                  <SelectValue placeholder="选择目标分组..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">不指定分组</SelectItem>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      生词本 → {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="min-h-[150px] p-4 border rounded-md bg-muted/30 flex flex-wrap gap-2 content-start items-start overflow-y-auto relative" role="status" aria-live="polite" aria-label="翻译进度">
            {pendingWords.map((word, index) => (
              <span
                key={`${index}-${word}`}
                data-word={word.toLowerCase()}
                className="px-3 py-1.5 bg-primary/10 text-primary border border-primary/20 rounded-md text-sm font-medium shadow-sm animate-[fadeIn_0.25s_ease-in-out]"
              >
                {word}
              </span>
            ))}
            
            {pendingWords.length === 0 && (
              <div className="flex flex-col items-center justify-center w-full py-8 animate-[fadeIn_0.3s_ease-in-out]">
                <div className="w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-3">
                  <Sparkles className="w-6 h-6 text-green-500" />
                </div>
                <span className="text-muted-foreground text-sm font-medium">
                  翻译完成！
                </span>
                <span className="text-muted-foreground text-xs mt-1">
                  已成功翻译并收录 {completedCount} 个词
                </span>
              </div>
            )}
          </div>
        ) : (
          <div>
            {inputStatus.type !== 'normal' && (
              <div className={`p-3 mb-3 rounded-md flex items-center gap-2 ${inputStatus.type === 'non-english' ? 'bg-yellow-50 text-yellow-700 border border-yellow-200' : 'bg-blue-50 text-blue-700 border border-blue-200'}`}>
                <Globe className="w-4 h-4" />
                <span className="text-sm font-medium">{inputStatus.message}</span>
              </div>
            )}
            <Textarea
              placeholder={`请输入英文单词或短语...
apple
gateway countries
take for granted`}
              className="min-h-[150px] resize-y"
              style={{ whiteSpace: 'pre-wrap' }}
              value={wordsInput}
              onChange={(e) => setWordsInput(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="输入要翻译的英文单词"
            />
          </div>
        )}
      </CardContent>
      <CardFooter className="flex justify-between items-center">
        <span className="text-xs text-gray-400 dark:text-muted-foreground">按 Ctrl+Enter 快速开始翻译</span>
        <Button onClick={handleProcess} disabled={isLoading} aria-label="开始翻译">
          {isLoading ? 'AI 翻译中...' : '开始翻译'}
        </Button>
      </CardFooter>
    </Card>
  );
}
