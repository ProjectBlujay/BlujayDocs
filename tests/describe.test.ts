// The description converter, construct by construct, from small pieces of Doxygen's XML.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { child, parseXml, type XmlNode } from '../scripts/lib/xml.ts';
import {
    defaultDeprecation,
    deprecationOf,
    describe,
    describeInline,
    unknownTagsIn,
} from '../scripts/reference/describe.ts';

function description(xml: string): XmlNode | undefined {
    return parseXml(`<detaileddescription>${xml}</detaileddescription>`)[0];
}

const links = (refid: string): string | undefined => (refid === 'window' ? '../window/' : undefined);

test('a paragraph keeps its words, and its line breaks become spaces', () => {
    assert.equal(describe(description('<para>Shows the\n   window.</para>'), links), 'Shows the window.');
});

test('paragraphs are separate blocks', () => {
    assert.equal(describe(description('<para>One.</para><para>Two.</para>'), links), 'One.\n\nTwo.');
});

test('text that looks like Markdown is escaped', () => {
    assert.equal(describe(description('<para>a*b [c] &lt;d&gt; e_f</para>'), links), 'a\\*b \\[c\\] \\<d\\> e\\_f');
});

test('inline code, bold and emphasis', () => {
    const markdown = describe(
        description('<para><computeroutput>Show()</computeroutput> <bold>now</bold>, <emphasis>once</emphasis></para>'),
        links,
    );
    assert.equal(markdown, '`Show()` **now**, *once*');
});

test('a reference to a documented entity links its page; one without a page stays text', () => {
    const markdown = describe(
        description(
            '<para><ref refid="window" kindref="compound">Window</ref> and <ref refid="other">Other</ref></para>',
        ),
        links,
    );
    assert.equal(markdown, '[Window](../window/) and Other');
});

test('inline code that is only a reference links the code', () => {
    const markdown = describe(
        description('<para><computeroutput><ref refid="window">Window</ref></computeroutput></para>'),
        links,
    );
    assert.equal(markdown, '[`Window`](../window/)');
});

test('a code example becomes a fenced C++ block with its spaces', () => {
    const xml =
        '<para><programlisting filename=".cpp"><codeline><highlight class="normal">auto<sp/>x<sp/>=<sp/>1;</highlight></codeline>' +
        '<codeline><highlight class="normal">x++;</highlight></codeline></programlisting></para>';
    assert.equal(describe(description(xml), links), '```cpp\nauto x = 1;\nx++;\n```');
});

test('lists, bulleted and numbered', () => {
    const bulleted =
        '<para><itemizedlist><listitem><para>One</para></listitem><listitem><para>Two</para></listitem></itemizedlist></para>';
    const numbered =
        '<para><orderedlist><listitem><para>One</para></listitem><listitem><para>Two</para></listitem></orderedlist></para>';
    assert.equal(describe(description(bulleted), links), '- One\n- Two');
    assert.equal(describe(description(numbered), links), '1. One\n2. Two');
});

test('@note and @warning become asides', () => {
    const note = '<para><simplesect kind="note"><para>Careful.</para></simplesect></para>';
    const warning = '<para><simplesect kind="warning"><para>Danger.</para></simplesect></para>';
    assert.equal(describe(description(note), links), ':::note\nCareful.\n:::');
    assert.equal(describe(description(warning), links), ':::caution\nDanger.\n:::');
});

test('@return and @see become labeled lines', () => {
    const xml =
        '<para><simplesect kind="return"><para>The size.</para></simplesect>' +
        '<simplesect kind="see"><para><ref refid="window">Window</ref></para></simplesect></para>';
    assert.equal(describe(description(xml), links), '**Returns:** The size.\n\n**See also:** [Window](../window/)');
});

test('@param becomes a short list, with a direction when it has one', () => {
    const xml =
        '<para><parameterlist kind="param"><parameteritem><parameternamelist><parametername>Size</parametername></parameternamelist>' +
        '<parameterdescription><para>How big.</para></parameterdescription></parameteritem>' +
        '<parameteritem><parameternamelist><parametername direction="out">OutText</parametername></parameternamelist>' +
        '<parameterdescription><para>What it wrote.</para></parameterdescription></parameteritem></parameterlist></para>';
    assert.equal(
        describe(description(xml), links),
        '**Parameters**\n\n- `Size`: How big.\n- `OutText` (out): What it wrote.',
    );
});

test('a table keeps its rows, its pipes escaped', () => {
    const xml =
        '<para><table rows="2" cols="2"><row><entry thead="yes"><para>Key</para></entry><entry thead="yes"><para>Value</para></entry></row>' +
        '<row><entry thead="no"><para>a|b</para></entry><entry thead="no"><para>1</para></entry></row></table></para>';
    assert.equal(describe(description(xml), links), '| Key | Value |\n| --- | --- |\n| a\\|b | 1 |');
});

test('a heading and a section title become small headings', () => {
    assert.equal(describe(description('<para><heading level="2">Use</heading></para>'), links), '#### Use');
    const section = '<sect1 id="s"><title>Why</title><para>Because.</para></sect1>';
    assert.equal(describe(description(section), links), '#### Why\n\nBecause.');
});

test('symbols and line breaks', () => {
    assert.equal(describe(description('<para>a<ndash/>b<linebreak/>c</para>'), links), 'a–b<br />c');
});

test('a brief reads on one line', () => {
    assert.equal(describeInline(description('<para>One.</para><para>Two.</para>'), links), 'One. Two.');
});

test('@deprecated becomes a caution, with the default sentence when it gives no reason', () => {
    const empty =
        '<para><xrefsect id="deprecated_1"><xreftitle>Deprecated</xreftitle><xrefdescription></xrefdescription></xrefsect></para>';
    const reasoned =
        '<para><xrefsect id="deprecated_2"><xreftitle>Deprecated</xreftitle><xrefdescription><para>Use Other.</para></xrefdescription></xrefsect></para>';
    assert.equal(describe(description(empty), links), `:::caution[Deprecated]\n${defaultDeprecation}\n:::`);
    assert.equal(describe(description(reasoned), links), ':::caution[Deprecated]\nUse Other.\n:::');

    const declaration = parseXml(`<memberdef><detaileddescription>${reasoned}</detaileddescription></memberdef>`)[0];
    assert.ok(declaration);
    assert.equal(deprecationOf(declaration, links), 'Use Other.');
});

test('a tag the converter doesn’t know keeps its text and is reported', () => {
    const node = description('<para><mystery>kept</mystery></para>');
    assert.equal(describe(node, links), 'kept');
    assert.deepEqual(unknownTagsIn(node), ['mystery']);
    assert.deepEqual(
        unknownTagsIn(
            child(
                parseXml('<a><detaileddescription><para>x</para></detaileddescription></a>')[0],
                'detaileddescription',
            ),
        ),
        [],
    );
});
