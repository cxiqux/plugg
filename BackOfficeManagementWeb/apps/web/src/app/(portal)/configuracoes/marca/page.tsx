'use client';

/**
 * Marca › Marca. White label do operador (GET/PUT /v1/manage/branding): nome, cores, logo e base do
 * QR vão para o app do motorista, o recibo, o QR impresso e o portal. `brand` mescla com o atual;
 * `texts` e `domains` substituem inteiros. O tema muda cor, logo, texto e domínio, nunca regra.
 */
import { fieldErrors, messageFor, type Branding } from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { QueryView, UnavailableTag } from '@/components/domain';
import { Qr } from '@/components/qr';
import { Banner, Button, Card, CardBody, CardHeader, Field, Input, PageHeader, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { contrastRatio, inkFor } from '@/lib/brand';

const HEX = /^#[0-9A-Fa-f]{6}$/;
const HTTPS = /^https:\/\/\S+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN = /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/;

/** Textos que o portal edita (as outras chaves de `texts` são mantidas como estão). */
const TEXTS = [
  { key: 'slogan', label: 'Slogan', max: 60, multiline: false },
  { key: 'welcome', label: 'Boas-vindas', max: 200, multiline: true },
  { key: 'termsUrl', label: 'Termos de uso (URL)', max: 300, multiline: false },
  { key: 'privacyUrl', label: 'Política de privacidade (URL)', max: 300, multiline: false },
] as const;

export default function BrandingPage() {
  const q = useQuery({ queryKey: ['branding'], queryFn: api.branding.get });
  return (
    <>
      <PageHeader title="Marca" description="No app do motorista, no recibo e no QR a marca é a sua. A RecarPlug fica só no back-office." />
      <QueryView query={q}>{(b) => <BrandingForm key={JSON.stringify(b)} b={b} />}</QueryView>
    </>
  );
}

function ColorField({ id, label, value, onChange, error }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Field label={label} htmlFor={id} error={error}>
      <div className="flex gap-2">
        <input
          type="color"
          aria-label={`${label} (seletor)`}
          value={HEX.test(value) ? value : '#000000'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-line bg-paper p-1"
        />
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="font-mono uppercase" maxLength={7} placeholder="#RRGGBB" aria-invalid={!!error} />
      </div>
    </Field>
  );
}

function BrandingForm({ b }: { b: Branding }) {
  const qc = useQueryClient();
  const [v, setV] = useState({
    name: b.brand.name ?? '',
    primaryColor: b.brand.primaryColor ?? '',
    secondaryColor: b.brand.secondaryColor ?? '',
    logoUrl: b.brand.logoUrl ?? '',
    qrBaseUrl: b.brand.qrBaseUrl ?? '',
    supportEmail: b.brand.supportEmail ?? '',
    whatsappUrl: b.whatsappUrl ?? '',
  });
  const [texts, setTexts] = useState<Record<string, string>>(b.texts);
  const [domains, setDomains] = useState<string[]>(b.domains);
  const [newDomain, setNewDomain] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: string) => setV((x) => ({ ...x, [k]: val }));

  const primary = HEX.test(v.primaryColor) ? v.primaryColor : '#C6F432';
  const secondary = HEX.test(v.secondaryColor) ? v.secondaryColor : '#121212';
  const contrast = HEX.test(v.primaryColor) && HEX.test(v.secondaryColor) ? contrastRatio(v.primaryColor, v.secondaryColor) : null;
  const displayName = v.name.trim() || 'Sua rede';

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (v.name && (v.name.trim().length < 2 || v.name.trim().length > 60)) e['brand.name'] = 'De 2 a 60 caracteres';
    if (v.primaryColor && !HEX.test(v.primaryColor)) e['brand.primaryColor'] = 'Cor em #RRGGBB';
    if (v.secondaryColor && !HEX.test(v.secondaryColor)) e['brand.secondaryColor'] = 'Cor em #RRGGBB';
    if (v.logoUrl && !HTTPS.test(v.logoUrl)) e['brand.logoUrl'] = 'Endereço completo começando com https://';
    if (v.qrBaseUrl && !HTTPS.test(v.qrBaseUrl)) e['brand.qrBaseUrl'] = 'Endereço completo começando com https://';
    if (v.supportEmail && !EMAIL.test(v.supportEmail.trim())) e['brand.supportEmail'] = 'E-mail inválido';
    if (v.whatsappUrl && !HTTPS.test(v.whatsappUrl)) e.whatsappUrl = 'Link completo começando com https:// (ex.: https://wa.me/5511999990000)';
    return e;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local = validate();
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      // `brand` mescla: só vão os campos preenchidos (a API não apaga um campo de marca).
      const brand = Object.fromEntries(
        (['name', 'primaryColor', 'secondaryColor', 'logoUrl', 'qrBaseUrl', 'supportEmail'] as const).filter((k) => v[k].trim()).map((k) => [k, v[k].trim()]),
      );
      const cleanTexts = Object.fromEntries(Object.entries(texts).filter(([, t]) => t.trim()));
      await api.branding.update({ brand, texts: cleanTexts, whatsappUrl: v.whatsappUrl.trim() || null, domains });
      toast.success('Marca salva. O app do motorista, o QR e o portal já usam os dados novos.');
      await qc.invalidateQueries({ queryKey: ['branding'] });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  function addDomain() {
    const d = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!DOMAIN.test(d)) {
      setErrors((x) => ({ ...x, domains: 'Domínio inválido. Ex.: recarga.suarede.com.br' }));
      return;
    }
    if (!domains.includes(d)) setDomains([...domains, d]);
    setNewDomain('');
    setErrors((x) => ({ ...x, domains: '' }));
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]" noValidate>
      <div className="flex min-w-0 flex-col gap-6">
        <Card>
          <CardHeader title="Identidade" description="Nome e cores do app do motorista, do recibo e do QR. O portal usa a cor principal." />
          <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Nome da rede" htmlFor="name" error={errors['brand.name']} className="sm:col-span-2">
              <Input id="name" value={v.name} onChange={(e) => set('name', e.target.value)} maxLength={60} />
            </Field>
            <ColorField id="primary" label="Cor principal" value={v.primaryColor} onChange={(c) => set('primaryColor', c)} error={errors['brand.primaryColor']} />
            <ColorField id="secondary" label="Cor secundária" value={v.secondaryColor} onChange={(c) => set('secondaryColor', c)} error={errors['brand.secondaryColor']} />
            <Field label="Logo (URL)" htmlFor="logoUrl" error={errors['brand.logoUrl']} hint="PNG ou SVG em https.">
              <Input id="logoUrl" value={v.logoUrl} onChange={(e) => set('logoUrl', e.target.value)} placeholder="https://..." />
            </Field>
            <Field label="Base do QR (URL)" htmlFor="qrBaseUrl" error={errors['brand.qrBaseUrl']} hint="Endereço que o QR do conector abre.">
              <Input id="qrBaseUrl" value={v.qrBaseUrl} onChange={(e) => set('qrBaseUrl', e.target.value)} placeholder="https://..." />
            </Field>
            <div className="flex items-center gap-2 text-xs text-muted sm:col-span-2">
              Ícone do app <UnavailableTag />
            </div>
          </CardBody>
        </Card>
        {contrast !== null && contrast < 3 && (
          <Banner tone="warning" title="Pouco contraste entre as cores">
            A cor principal sobre a secundária tem contraste {contrast.toFixed(1)}:1. Botões e o QR ficam difíceis de ler; o mínimo recomendado é 3:1.
          </Banner>
        )}
        <Card>
          <CardHeader title="Suporte" description="Aparece na tela de ajuda do app do motorista." />
          <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="E-mail do suporte" htmlFor="supportEmail" error={errors['brand.supportEmail']}>
              <Input id="supportEmail" type="email" value={v.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} />
            </Field>
            <Field label="Link do WhatsApp" htmlFor="whatsappUrl" error={errors.whatsappUrl} hint="Em branco: o app não mostra o WhatsApp.">
              <Input id="whatsappUrl" value={v.whatsappUrl} onChange={(e) => set('whatsappUrl', e.target.value)} placeholder="https://wa.me/5511999990000" />
            </Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Textos" description={b.termsVersion ? `Versão dos termos em vigor: ${b.termsVersion}.` : undefined} />
          <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {TEXTS.map((t) => (
              <Field key={t.key} label={t.label} htmlFor={`text-${t.key}`} error={errors[`texts.${t.key}`]} className={t.multiline ? 'sm:col-span-2' : undefined}>
                {t.multiline ? (
                  <Textarea id={`text-${t.key}`} value={texts[t.key] ?? ''} onChange={(e) => setTexts((x) => ({ ...x, [t.key]: e.target.value }))} maxLength={t.max} className="min-h-20" />
                ) : (
                  <Input id={`text-${t.key}`} value={texts[t.key] ?? ''} onChange={(e) => setTexts((x) => ({ ...x, [t.key]: e.target.value }))} maxLength={t.max} />
                )}
              </Field>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Domínios do portal" description="Até 5. Cada domínio é único na plataforma e leva à sua rede." />
          <CardBody className="flex flex-col gap-3">
            {domains.length === 0 ? (
              <p className="text-sm text-muted">Nenhum domínio próprio.</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {domains.map((d) => (
                  <li key={d} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 font-mono text-[13px]">
                    {d}
                    <button type="button" onClick={() => setDomains(domains.filter((x) => x !== d))} aria-label={`Remover ${d}`} className="text-muted hover:text-danger">
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {domains.length < 5 && (
              <div className="flex gap-2">
                <Input
                  aria-label="Novo domínio"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDomain();
                    }
                  }}
                  placeholder="recarga.suarede.com.br"
                  aria-invalid={!!errors.domains}
                />
                <Button icon={<Plus className="size-4" />} onClick={addDomain} disabled={!newDomain.trim()}>
                  Adicionar
                </Button>
              </div>
            )}
            {errors.domains && <p className="text-xs text-danger">{errors.domains}</p>}
          </CardBody>
        </Card>
        <div className="flex justify-end">
          <Button type="submit" variant="dark" loading={busy}>
            Salvar marca
          </Button>
        </div>
      </div>

      <aside className="flex flex-col gap-4 xl:sticky xl:top-6 xl:self-start">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Prévia do app do motorista</p>
        <div className="mx-auto w-[240px] overflow-hidden rounded-[32px] border-[6px] border-line-strong shadow-xl" style={{ background: secondary }}>
          <div className="flex h-[400px] flex-col justify-between p-5" style={{ color: inkFor(secondary) }}>
            <div className="flex items-center gap-2 pt-4">
              {HTTPS.test(v.logoUrl) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={v.logoUrl} alt="" className="h-8 w-auto" />
              ) : (
                <span className="grid size-8 place-items-center rounded-lg font-display font-bold" style={{ background: primary, color: inkFor(primary) }}>
                  {displayName.slice(0, 1)}
                </span>
              )}
              <span className="font-display font-semibold">{displayName}</span>
            </div>
            <div>
              <p className="font-display text-2xl leading-tight font-bold">{texts.slogan || 'Seu slogan aqui'}</p>
              {texts.welcome && <p className="mt-2 text-[13px] opacity-75">{texts.welcome}</p>}
            </div>
            <div className="flex flex-col gap-2">
              <span className="rounded-2xl py-3 text-center text-sm font-semibold" style={{ background: primary, color: inkFor(primary) }}>
                Criar conta
              </span>
              <span className="rounded-2xl border py-3 text-center text-sm font-medium" style={{ borderColor: `${inkFor(secondary)}33` }}>
                Já tenho conta
              </span>
            </div>
          </div>
        </div>
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Adesivo do QR</p>
        <div className="theme-light mx-auto w-[220px] overflow-hidden rounded-lg border border-line bg-white">
          <div className="px-3 py-2 text-xs font-semibold" style={{ background: secondary, color: inkFor(secondary) }}>
            {displayName}
          </div>
          <div className="flex flex-col items-center gap-1 p-3">
            <div className="rounded-lg p-1" style={{ boxShadow: `0 0 0 3px ${primary}` }}>
              <Qr value={`${HTTPS.test(v.qrBaseUrl) ? v.qrBaseUrl.replace(/\/$/, '') : 'https://exemplo.app/c'}/QR-A7K2Q9`} size={110} label="Prévia do QR" />
            </div>
            <span className="font-mono text-lg font-bold tracking-[0.25em] text-ink">A7K2Q9</span>
          </div>
        </div>
      </aside>
    </form>
  );
}
