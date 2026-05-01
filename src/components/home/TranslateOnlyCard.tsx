'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Languages, Copy, ClipboardPaste, Key, ChevronDown, Settings2, ShieldCheck } from 'lucide-react';
import { useAnalytics } from '@/lib/analytics';

const MAX_LENGTH = 8000;
const DAILY_FREE_LIMIT = 10;

const VENDOR_PRESETS = [
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { name: 'Moonshot', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { name: 'Zhipu (GLM)', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { name: 'Qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-turbo' },
  { name: 'SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
];

export function TranslateOnlyCard() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [result, setResult] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isClearConfirm, setIsClearConfirm] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isCopied, setIsCopied] = useState(false);
  const { trackTranslateOnly } = useAnalytics();

  // Usage tracking
  const [usedCount, setUsedCount] = useState(0);
  const [remaining, setRemaining] = useState(DAILY_FREE_LIMIT);
  const [hasOwnApiKey, setHasOwnApiKey] = useState(false);
  const [isLimitExceeded, setIsLimitExceeded] = useState(false);

  // API config form
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState('https://api.openai.com/v1');
  const [apiModel, setApiModel] = useState('gpt-4o-mini');
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [showSecurityDetail, setShowSecurityDetail] = useState(false);

  const charCount = input.length;
  const isOverLimit = charCount > MAX_LENGTH;
  const progressIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const fetchUsage = useCallback(async () => {
    try {
      const res = await fetch('/api/translate-only');
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setUsedCount(data.data.usedCount);
          setRemaining(data.data.remaining);
          setHasOwnApiKey(data.data.hasOwnApiKey);
          setIsLimitExceeded(data.data.usedCount >= DAILY_FREE_LIMIT);

          // Pre-fill API config if user has one
          if (data.data.hasOwnApiKey && data.data.userApiConfig) {
            setApiBaseUrl(data.data.userApiConfig.baseUrl || 'https://api.openai.com/v1');
            setApiModel(data.data.userApiConfig.model || 'gpt-4o-mini');
          }
        }
      }
    } catch {
      // Silently fail
    }
  }, []);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  useEffect(() => {
    return () => {
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    };
  }, []);

  const startFakeProgress = () => {
    setProgress(0);
    let current = 0;
    
    progressIntervalRef.current = setInterval(() => {
      current += Math.random() * 8 + 2;
      if (current >= 90) {
        current = 90 + Math.random() * 5;
      }
      setProgress(Math.min(current, 95));
    }, 300);
  };

  const finishProgress = () => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setProgress(100);
    setTimeout(() => setProgress(0), 500);
  };

  const handleSaveApiConfig = async () => {
    if (!apiKeyInput.trim()) {
      alert('请输入 API Key');
      return;
    }
    setIsSavingConfig(true);
    try {
      const res = await fetch('/api/user-api-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: apiKeyInput.trim(),
          baseUrl: apiBaseUrl.trim(),
          model: apiModel.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setHasOwnApiKey(true);
        setApiKeyInput('');
        setShowApiConfig(false);
        await fetchUsage();
      } else {
        alert(data.error || '保存失败');
      }
    } catch {
      alert('保存失败，请重试');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleClearApiConfig = async () => {
    if (!confirm('确定要清除你的 API 配置吗？')) return;
    try {
      const res = await fetch('/api/user-api-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: '', baseUrl: '', model: '' }),
      });
      const data = await res.json();
      if (data.success) {
        setHasOwnApiKey(false);
        setApiKeyInput('');
        setApiBaseUrl('https://api.openai.com/v1');
        setApiModel('gpt-4o-mini');
        await fetchUsage();
      }
    } catch {
      alert('清除失败，请重试');
    }
  };

  const handleTranslate = async () => {
    if (isLoading) return;
    if (!input.trim()) return;
    setIsClearConfirm(false);

    // Check if limit exceeded and user doesn't have own key
    if (isLimitExceeded && !hasOwnApiKey) {
      setShowApiConfig(true);
      return;
    }

    setIsLoading(true);
    startFakeProgress();
    
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000);
      
      const response = await fetch('/api/translate-only', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: input.trim(),
          useOwnKey: isLimitExceeded && hasOwnApiKey,
        }),
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);

      if (response.status === 403) {
        const errorData = await response.json();
        if (errorData.error === 'DAILY_LIMIT_EXCEEDED_OWN_KEY_AVAILABLE' || errorData.error === 'DAILY_LIMIT_EXCEEDED') {
          setIsLimitExceeded(true);
          setShowApiConfig(true);
          throw new Error(`今日免费翻译次数已用完（${DAILY_FREE_LIMIT}/${DAILY_FREE_LIMIT}）${!hasOwnApiKey ? '，请配置你自己的 API Key 继续' : '，请使用自己的 API Key'}`);
        }
        throw new Error(errorData.error || 'Translation failed');
      }
      
      if (!response.ok) {
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          const errorData = await response.json();
          throw new Error(errorData.error || 'Translation failed');
        } else {
          throw new Error('Translation service temporarily unavailable. Please try again later.');
        }
      }
      
      const data = await response.json();
      if (!data.success) {
        throw new Error(data.error || 'Translation failed');
      }
      
      setResult(data.data?.translation || '');
      setUsedCount(data.data?.usedCount ?? usedCount);
      setRemaining(data.data?.remaining ?? remaining);
      if ((data.data?.usedCount ?? 0) >= DAILY_FREE_LIMIT) {
        setIsLimitExceeded(true);
      }
      finishProgress();
      trackTranslateOnly(input.length);
    } catch (error: unknown) {
      const err = error as Error;
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
        progressIntervalRef.current = null;
      }
      setProgress(0);
      if (err.name === 'AbortError') {
        alert('翻译请求超时，请重试');
      } else {
        alert(err.message || 'Translation failed');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleTranslate();
    }
  };

  const handleCopy = async () => {
    if (!result.trim()) return;
    try {
      await navigator.clipboard.writeText(result);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      alert('复制失败，请手动复制');
    }
  };

  const handleClear = () => {
    if (!isClearConfirm) {
      setIsClearConfirm(true);
      return;
    }
    setInput('');
    setResult('');
    setIsClearConfirm(false);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setInput(text);
      setIsClearConfirm(false);
    } catch (error) {
      alert('无法读取剪贴板内容');
    }
  };

  return (
    <Card className="border-2 shadow-sm">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between space-y-3 sm:space-y-0">
          <div>
            <CardTitle className="text-base sm:text-lg flex items-center gap-2">
              <Languages className="w-4 h-4 sm:w-5 sm:h-5 text-primary" aria-hidden="true" />
              Translate Only
              {!isLimitExceeded && (
                <span className="text-xs font-normal text-muted-foreground ml-1">
                  ({remaining}/{DAILY_FREE_LIMIT})
                </span>
              )}
              {isLimitExceeded && hasOwnApiKey && (
                <span className="text-xs font-normal text-green-600 dark:text-green-400 ml-1">
                  (使用自有Key)
                </span>
              )}
            </CardTitle>
            <CardDescription className="mt-1.5 text-xs sm:text-sm">
              中英互译，最多 {charCount}/{MAX_LENGTH} 字符，仅返回翻译文本，不写入生词本
            </CardDescription>
          </div>
          <CollapsibleTrigger asChild>
            <Button
              variant={isOpen ? 'secondary' : 'outline'}
              size="sm"
              className="gap-1.5 sm:gap-2 h-8 text-xs sm:text-sm px-2.5 sm:px-3"
              aria-expanded={isOpen}
              aria-controls="translate-only-content"
            >
              {isOpen ? '收起' : '打开'}
            </Button>
          </CollapsibleTrigger>
        </CardHeader>
        <CollapsibleContent id="translate-only-content">
          <CardContent className="pt-0 space-y-3">
            {/* Usage indicator */}
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isLimitExceeded
                      ? 'bg-red-500'
                      : remaining <= 3
                        ? 'bg-yellow-500'
                        : 'bg-green-500'
                  }`}
                  style={{ width: `${Math.min((usedCount / DAILY_FREE_LIMIT) * 100, 100)}%` }}
                />
              </div>
              <span className={`whitespace-nowrap ${isLimitExceeded ? 'text-red-500 font-medium' : ''}`}>
                {isLimitExceeded ? '已达上限' : `剩余 ${remaining} 次`}
              </span>
            </div>

            {/* API config toggle */}
            {(isLimitExceeded || hasOwnApiKey) && (
              <button
                type="button"
                className="flex items-center gap-1.5 text-xs text-primary hover:underline"
                onClick={() => setShowApiConfig(!showApiConfig)}
              >
                <Key className="w-3.5 h-3.5" />
                {hasOwnApiKey ? '已配置自有 API Key' : '配置自己的 API Key'}
                <ChevronDown className={`w-3 h-3 transition-transform ${showApiConfig ? 'rotate-180' : ''}`} />
              </button>
            )}

            {/* API Config Form */}
            {showApiConfig && (
              <div className="rounded-md border bg-muted/30 p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  <Settings2 className="w-4 h-4" />
                  配置你自己的大模型 API
                </div>
                <p className="text-xs text-muted-foreground">
                  免费额度用完后，使用你自己的 API Key 翻译，不消耗服务器配额。支持所有 OpenAI 兼容接口。
                </p>

                {/* Vendor presets */}
                <div>
                  <div className="text-xs mb-1.5 text-muted-foreground">快速选择厂商</div>
                  <div className="flex flex-wrap gap-1.5">
                    {VENDOR_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        className="px-2 py-0.5 text-xs rounded-md border border-border hover:bg-primary/10 hover:border-primary/30 transition-colors"
                        onClick={() => {
                          setApiBaseUrl(p.baseUrl);
                          setApiModel(p.model);
                        }}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="user-api-key" className="text-xs text-muted-foreground">API Key *</label>
                  <Input
                    id="user-api-key"
                    type="password"
                    placeholder="sk-..."
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    className="mt-0.5 h-8 text-sm"
                  />
                </div>

                {/* Security assurance prompt */}
                <div className="rounded-md bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800/50 p-2">
                  <div className="flex items-start gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-green-600 dark:text-green-400 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-green-700 dark:text-green-300 font-medium">
                        你的 API Key 安全有保障，网站管理员无法偷用
                      </p>
                      <button
                        type="button"
                        className="text-[11px] text-green-600 dark:text-green-400 hover:underline mt-0.5"
                        onClick={() => setShowSecurityDetail(!showSecurityDetail)}
                      >
                        {showSecurityDetail ? '收起详情 ▲' : '了解我们的保密措施 ▼'}
                      </button>
                    </div>
                  </div>
                  {showSecurityDetail && (
                    <div className="mt-2 ml-5 space-y-1.5 text-[11px] text-green-700 dark:text-green-300/80">
                      <div className="flex items-start gap-1.5">
                        <span className="text-green-500 mt-px">•</span>
                        <p><span className="font-medium">AES-256-GCM 加密存储</span>：你的 Key 保存前会经过军事级加密，即使数据库泄露也无法还原明文</p>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="text-green-500 mt-px">•</span>
                        <p><span className="font-medium">仅用于你的翻译请求</span>：Key 只在你本人发起翻译时被解密使用，绝不用于其他目的</p>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="text-green-500 mt-px">•</span>
                        <p><span className="font-medium">不经手人工</span>：所有操作由代码自动完成，管理员无法查看或导出你的明文 Key</p>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="text-green-500 mt-px">•</span>
                        <p><span className="font-medium">随时可清除</span>：你可以一键清除配置，加密数据将立即从数据库中删除</p>
                      </div>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="user-api-base-url" className="text-xs text-muted-foreground">Base URL</label>
                    <Input
                      id="user-api-base-url"
                      placeholder="https://api.openai.com/v1"
                      value={apiBaseUrl}
                      onChange={(e) => setApiBaseUrl(e.target.value)}
                      className="mt-0.5 h-8 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="user-api-model" className="text-xs text-muted-foreground">Model</label>
                    <Input
                      id="user-api-model"
                      placeholder="gpt-4o-mini"
                      value={apiModel}
                      onChange={(e) => setApiModel(e.target.value)}
                      className="mt-0.5 h-8 text-sm"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="h-7 text-xs"
                    onClick={handleSaveApiConfig}
                    disabled={isSavingConfig || !apiKeyInput.trim()}
                  >
                    {isSavingConfig ? '保存中...' : '保存配置'}
                  </Button>
                  {hasOwnApiKey && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs text-destructive hover:text-destructive"
                      onClick={handleClearApiConfig}
                    >
                      清除配置
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="relative">
              <label htmlFor="translate-only-input" className="sr-only">输入要翻译的文本</label>
              <Textarea
                id="translate-only-input"
                placeholder="请输入中文或英文..."
                className="min-h-[110px] resize-y"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setIsClearConfirm(false);
                }}
                onKeyDown={handleKeyDown}
                aria-describedby={isOverLimit ? 'char-limit-warning' : undefined}
              />
              {isOverLimit && (
                <p id="char-limit-warning" className="text-xs text-destructive mt-1" role="alert">
                  已超过 {MAX_LENGTH} 字符限制
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={handlePaste} aria-label="从剪贴板粘贴">
                <ClipboardPaste className="w-4 h-4 mr-1" aria-hidden="true" />
                粘贴
              </Button>
              <Button variant="outline" onClick={handleClear} aria-label={isClearConfirm ? '再次点击确认清空' : '清空输入'}>
                {isClearConfirm ? '再按一次' : '清空'}
              </Button>
              <Button
                onClick={handleTranslate}
                disabled={isLoading || !input.trim() || isOverLimit || (isLimitExceeded && !hasOwnApiKey)}
                aria-label="开始翻译"
              >
                {isLoading ? '翻译中...' : isLimitExceeded && hasOwnApiKey ? '用自己的Key翻译' : '开始翻译'}
              </Button>
            </div>
            
            {isLoading && (
              <div className="space-y-1.5" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label="翻译进度">
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-blue-50 dark:bg-blue-950">
                  <div
                    className="h-full bg-blue-500 dark:bg-blue-400 transition-all duration-300 ease-out rounded-full"
                    style={{ width: `${progress}%` }}
                  >
                    <div className="absolute inset-0 w-full animate-progress-shimmer bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                  </div>
                </div>
                <p className="text-xs text-center text-muted-foreground">
                  AI 正在翻译{progress < 95 ? '...' : '，即将完成！'}
                </p>
              </div>
            )}
            
            {result && (
              <div className="rounded-md border bg-gray-50 dark:bg-muted/50 p-3">
                <div className="flex justify-end mb-2">
                  <Button
                    variant={isCopied ? "default" : "outline"}
                    size="sm"
                    className="h-8 px-2.5 text-xs gap-1.5"
                    onClick={handleCopy}
                    aria-label={isCopied ? '已复制到剪贴板' : '复制翻译结果'}
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    {isCopied ? '已复制' : '复制'}
                  </Button>
                </div>
                <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap">{result}</p>
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
