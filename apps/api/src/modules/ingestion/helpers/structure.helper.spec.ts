import { TextBlockTypeEnum } from '@manuals/shared';

import { markdownToBlocks, plainTextToBlocks } from './structure.helper';

describe('structure helper (unit)', () => {
  describe('markdownToBlocks()', () => {
    const markdown = [
      '# Fictio KO-60',
      '',
      '## 5. Cleaning',
      '',
      '### Pump filter',
      '',
      'Clean the filter every week.',
      'It takes two minutes.',
      '',
      '- Unplug the machine.',
      '- Open the flap',
      '  at the bottom.',
      '',
      '## 6. Error codes',
      '',
      '| Code | Cause |',
      '|---|---|',
      '| E-1 | No water |',
      'After the table.'
    ].join('\n');
    const blocks = markdownToBlocks(markdown);

    it('gives the title no section and nests subsections under their section', () => {
      expect(blocks.filter(block => block.type === TextBlockTypeEnum.HEADING).map(block => [block.text, block.section])).toEqual([
        ['Fictio KO-60', null],
        ['5. Cleaning', '5. Cleaning'],
        ['Pump filter', '5. Cleaning › Pump filter'],
        ['6. Error codes', '6. Error codes']
      ]);
    });

    it('joins soft-wrapped lines of a paragraph and keeps a list as one block, an item per line', () => {
      const paragraphs = blocks.filter(block => block.type === TextBlockTypeEnum.PARAGRAPH).map(block => block.text);

      expect(paragraphs).toEqual([
        'Clean the filter every week. It takes two minutes.',
        '- Unplug the machine.\n- Open the flap at the bottom.',
        'After the table.'
      ]);
    });

    it('keeps a table as one block, header included, in its section', () => {
      const table = blocks.find(block => block.type === TextBlockTypeEnum.TABLE);

      expect(table).toMatchObject({ text: '| Code | Cause |\n|---|---|\n| E-1 | No water |', section: '6. Error codes' });
    });
  });

  describe('plainTextToBlocks()', () => {
    const text = [
      '3 Error codes',
      'If the display shows a code, look it up in the',
      'table below. Codes are temperature-',
      'related or door-related.',
      '3.2 Oven',
      'E-3 Door not closed. Close the door',
      'firmly.',
      'E-5 Temperature sensor fault',
      'Switch the oven off.',
      '1. Remove all accessories from the oven before starting a pyrolysis',
      'cycle.'
    ].join('\n');
    const blocks = plainTextToBlocks([{ page: 7, text }]);

    it('detects numbered headings with their nesting', () => {
      expect(blocks.filter(block => block.type === TextBlockTypeEnum.HEADING).map(block => block.section)).toEqual([
        '3 Error codes',
        '3 Error codes › 3.2 Oven'
      ]);
    });

    it('rejoins wrapped lines into one paragraph, keeping a line-end hyphen', () => {
      expect(blocks[1]).toMatchObject({
        type: TextBlockTypeEnum.PARAGRAPH,
        text: 'If the display shows a code, look it up in the table below. Codes are temperature-related or door-related.',
        page: 7
      });
    });

    it('turns consecutive code lines into one table, keeping the wrapped remedy with its code', () => {
      const table = blocks.find(block => block.type === TextBlockTypeEnum.TABLE);

      expect(table?.text).toBe('E-3 Door not closed. Close the door firmly.\nE-5 Temperature sensor fault Switch the oven off.');
    });

    it('does not take the wrapped first line of a numbered step for a heading', () => {
      expect(blocks.at(-1)).toMatchObject({
        type: TextBlockTypeEnum.PARAGRAPH,
        text: '1. Remove all accessories from the oven before starting a pyrolysis cycle.'
      });
    });
  });

  describe('plainTextToBlocks() with a PDF outline', () => {
    const outline = [
      { title: 'CONTENTS', level: 2 },
      { title: '1.  SAFETY INFORMATION', level: 2 },
      { title: '4.4 OptiHeat Control (3 step Residual heat indicator)', level: 3 },
      { title: '10. ENERGY EFFICIENCY', level: 2 }
    ];
    const text = [
      'CONTENTS',
      '1. SAFETY INFORMATION......................2',
      '10. ENERGY EFFICIENCY.................. 18',
      'Thank you for choosing this appliance.',
      '1. SAFETY INFORMATION',
      'Read these instructions carefully.',
      'Right rear',
      'Before the first use, clean the hob.',
      '4.4 OptiHeat Control (3 step',
      'Residual heat indicator)',
      'The indicator shows residual heat.',
      '10. ENERGY EFFICIENCY',
      'Energy consumption: 181 Wh/kg.',
      '11. ENVIRONMENTAL CONCERNS',
      'Recycle materials with the symbol.'
    ].join('\n');
    const blocks = plainTextToBlocks([{ page: 2, text }], outline);
    const headings = blocks.filter(block => block.type === TextBlockTypeEnum.HEADING);

    it('takes headings only from the outline, ignoring heading-like lines such as table labels', () => {
      expect(headings.map(block => block.text)).not.toContain('Right rear');
      expect(blocks.find(block => block.text.includes('Right rear'))?.type).toBe(TextBlockTypeEnum.PARAGRAPH);
    });

    it('joins a heading wrapped across lines and nests it at its outline level', () => {
      expect(headings.find(block => block.text.startsWith('4.4'))).toMatchObject({
        text: '4.4 OptiHeat Control (3 step Residual heat indicator)',
        section: '1. SAFETY INFORMATION › 4.4 OptiHeat Control (3 step Residual heat indicator)'
      });
    });

    it('drops the table of contents entries', () => {
      expect(blocks.some(block => block.text.includes('....'))).toBe(false);
      expect(blocks.some(block => block.text.includes('ENERGY EFFICIENCY 18'))).toBe(false);
    });

    it('recognises a section missing from the outline by its next top-level number', () => {
      expect(headings.map(block => block.section)).toContain('11. ENVIRONMENTAL CONCERNS');
    });
  });
});
