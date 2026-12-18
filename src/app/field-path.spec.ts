import { contextField, escapeHtml, evalTarget, fillTemplate, getPath, setPath } from './field-path';

describe('field-path', () => {
  const actor = () => ({
    name: 'Kira',
    system: { attributes: { control: { value: 9 } }, disciplines: { command: { value: 3 } }, 'sleight-of-hand': 2 },
    items: [
      { type: 'heritage', name: 'Akoros' },
      { type: 'ability', name: 'Saboteur' },
      { type: 'ability', name: 'Veteran' },
    ],
    talents: [{ name: 'Tough', level: 1 }, { name: 'Quick', level: 2 }],
  });

  it('reads nested fields and Foundry item types', () => {
    const a = actor();
    expect(getPath(a, 'system.attributes.control.value')).toBe(9);
    expect(getPath(a, 'items.heritage.name')).toBe('Akoros');
    expect(getPath(a, 'items.ability').length).toBe(2);
    expect(Object.keys(getPath(a, 'items.ability', false))).toEqual(['Saboteur', 'Veteran']);
    expect(getPath(a, 'talents.1.name')).toBe('Quick');
  });

  it('returns undefined instead of throwing on missing paths', () => {
    expect(getPath(actor(), 'system.missing.deep.value')).toBeUndefined();
    expect(getPath(null, 'a.b')).toBeUndefined();
    expect(getPath(actor(), 'name.length.x')).toBeUndefined();
  });

  it('writes values, creating intermediate objects', () => {
    const a: any = actor();
    expect(setPath(a, 'system.stress.value', 4)).toBeTrue();
    expect(a.system.stress.value).toBe(4);
    expect(setPath(a, 'items.heritage.name', 'Iruvia')).toBeTrue();
    expect(a.items[0].name).toBe('Iruvia');
    expect(setPath(a, 'talents.0.level', 3)).toBeTrue();
    expect(a.talents[0].level).toBe(3);
  });

  it('refuses ambiguous writes', () => {
    const a: any = actor();
    expect(setPath(a, 'items.ability.name', 'x')).toBeFalse();
    expect(setPath(a, 'items.nothing.name', 'x')).toBeFalse();
  });

  it('evaluates target expressions', () => {
    const a = actor();
    expect(evalTarget(a, 'system.attributes.control.value + system.disciplines.command.value')).toBe(12);
    expect(evalTarget(a, 'system.attributes.control.value - 2')).toBe(7);
    expect(evalTarget(a, 'system.sleight-of-hand + 1')).toBe(3);
    expect(evalTarget(a, 'system.nope')).toBe(0);
  });

  it('escapes HTML in templates', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    const html = fillTemplate('<h1>{{name}}</h1>', ['name'], () => '<script>x</script>');
    expect(html).toBe('<h1>&lt;script&gt;x&lt;/script&gt;</h1>');
  });

  it('builds context paths', () => {
    expect(contextField('talents.$', 'name', 1)).toBe('talents.1.name');
    expect(contextField('', 'name')).toBe('name');
  });

  it('reads and writes Roll20 attributes with @name', () => {
    const r20: any = { name: 'Pell', attribs: [{ name: 'stress', current: '2', max: '' }, { name: 'hp', current: '7', max: '10' }, { name: 'gold', current: '1', max: '' }, { name: 'gold_max', current: '9', max: '' }] };
    expect(getPath(r20, '@stress')).toBe('2');
    expect(getPath(r20, '@hp.max')).toBe('10');
    expect(getPath(r20, '@gold.max')).toBe('9');
    expect(getPath(r20, '@missing')).toBeUndefined();
    expect(setPath(r20, '@stress', 4)).toBeTrue();
    expect(r20.attribs[0].current).toBe('4');
    expect(setPath(r20, '@trauma', 1)).toBeTrue();
    expect(getPath(r20, '@trauma')).toBe('1');
    expect(setPath({ name: 'x' }, '@stress', 1)).toBeFalse();
  });

  it('evaluates a target with paths read as the sheet keeps them (Roll20 names, derived values)', () => {
    const data = { system: { a: { value: 3 } } };
    expect(evalTarget(data, 'system.a.value + 2')).toBe(5);
    const read = (p: string) => (p === 'system.skills.x.target' ? '11' : p === 'system.a.value' ? 7 : undefined);
    expect(evalTarget(data, 'system.skills.x.target - system.a.value', read)).toBe(4);
    expect(evalTarget(data, '12', read)).toBe(12);
  });
});
