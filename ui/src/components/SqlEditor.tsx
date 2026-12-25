import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completeFromList,
  ifNotIn,
  type Completion,
  type CompletionContext,
  type CompletionSource,
} from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
} from '@codemirror/commands';
import {
  LanguageSupport,
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import {
  MSSQL,
  MySQL,
  PostgreSQL,
  SQLite,
  StandardSQL,
  keywordCompletionSource,
  schemaCompletionSource,
  type SQLDialect,
} from '@codemirror/lang-sql';
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder as cmPlaceholder,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { useEffect, useMemo, useRef } from 'react';
import type { AdapterType, TableInfo } from '../lib/types';
import {
  buildSqlIntelligence,
  identifierAtCursor,
  isQualifiedIdentifierAt,
  referencedColumnCompletions,
  sqlFunctionSuggestions,
  type SqlIntelligence,
  type SqlIntelligenceKey,
} from '../lib/query-intelligence';

interface SqlEditorProps {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  adapter?: AdapterType;
  tables: TableInfo[];
  configuredSchema?: string;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}

const SQL_EXCLUDED_NODES = [
  'String',
  'LineComment',
  'BlockComment',
  'QuotedIdentifier',
] as const;

const sqlHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--color-info)', fontWeight: '500' },
  { tag: [tags.typeName, tags.bool], color: '#c4b5fd' },
  { tag: tags.standard(tags.name), color: '#67e8f9' },
  { tag: tags.number, color: 'var(--color-warn)' },
  { tag: tags.string, color: '#86efac' },
  { tag: tags.special(tags.string), color: '#93c5fd' },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: 'var(--color-faint)',
    fontStyle: 'italic',
  },
  { tag: tags.null, color: 'var(--color-faint)', fontStyle: 'italic' },
  { tag: tags.operator, color: 'var(--color-muted)' },
  {
    tag: [tags.punctuation, tags.paren, tags.brace, tags.squareBracket],
    color: 'var(--color-muted)',
  },
  { tag: tags.variableName, color: 'var(--color-muted)' },
  { tag: tags.name, color: 'var(--color-ink)' },
]);

const editorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'transparent',
      color: 'var(--color-ink)',
      fontSize: '12px',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: 'var(--font-mono)',
      lineHeight: '1.7',
    },
    '.cm-content': {
      padding: '10px 0',
      caretColor: 'var(--color-accent)',
    },
    '.cm-line': {
      padding: '0 12px',
    },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      border: 'none',
      color: 'var(--color-faint)',
      paddingLeft: '4px',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      minWidth: '2.25em',
      padding: '0 10px 0 8px',
      fontSize: '10px',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgb(255 255 255 / 0.025)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: 'var(--color-muted)',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: 'rgb(34 197 94 / 0.24)',
      },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--color-accent)',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgb(34 197 94 / 0.16)',
      outline: '1px solid rgb(34 197 94 / 0.35)',
    },
    '.cm-placeholder': {
      color: 'var(--color-faint)',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--color-panel)',
      border: '1px solid var(--color-line-strong)',
      borderRadius: '10px',
      boxShadow: '0 18px 48px rgb(0 0 0 / 0.55)',
      color: 'var(--color-ink)',
      fontFamily: 'var(--font-mono)',
      overflow: 'hidden',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': {
      minWidth: '300px',
      maxHeight: '18rem',
      padding: '4px',
      fontFamily: 'var(--font-mono)',
      fontSize: '11px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
      borderRadius: '6px',
      padding: '5px 8px',
      lineHeight: '1.35',
      color: 'var(--color-muted)',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'rgb(34 197 94 / 0.14)',
      color: 'var(--color-ink)',
    },
    '&.cm-focused .cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]':
      {
        backgroundColor: 'rgb(34 197 94 / 0.14)',
        color: 'var(--color-ink)',
      },
    '.cm-completionMatchedText': {
      color: 'var(--color-accent)',
      fontWeight: '600',
      textDecoration: 'none',
    },
    '.cm-completionDetail': {
      marginLeft: '0.75em',
      color: 'var(--color-faint)',
      fontSize: '10px',
      fontStyle: 'normal',
    },
    '.cm-completionIcon': {
      width: '1.1em',
      paddingRight: '0.35em',
      fontSize: '100%',
      opacity: '0.85',
    },
    '.cm-completionIcon-table': {
      '&:after': { content: "'▦'" },
    },
    '.cm-completionIcon-schema': {
      '&:after': { content: "'▤'" },
    },
    '.cm-completionIcon-function': {
      '&:after': { content: "'ƒ'" },
    },
    '.cm-completionIcon-keyword': {
      '&:after': { content: "'K'" },
    },
    '.cm-completionIcon-variable': {
      '&:after': { content: "'V'" },
    },
    '.cm-completionIcon-type': {
      '&:after': { content: "'T'" },
    },
  },
  { dark: true }
);

function sqlDialectFor(key: SqlIntelligenceKey): SQLDialect {
  switch (key) {
    case 'postgresql':
    case 'duckdb':
      return PostgreSQL;
    case 'mysql':
      return MySQL;
    case 'sqlite':
      return SQLite;
    case 'sqlserver':
      return MSSQL;
    default:
      return StandardSQL;
  }
}

function dialectWordSet(dialect: SQLDialect): Set<string> {
  const words = [
    dialect.spec.keywords,
    dialect.spec.builtin,
    dialect.spec.types,
  ]
    .filter((value): value is string => Boolean(value))
    .join(' ')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return new Set(words);
}

function functionCompletions(
  dialect: SQLDialect,
  dialectKey: SqlIntelligenceKey
): Completion[] {
  const knownWords = dialectWordSet(dialect);

  return sqlFunctionSuggestions(dialectKey)
    .filter((suggestion) => !knownWords.has(suggestion.label.toLowerCase()))
    .map((suggestion) => ({
      label: suggestion.label,
      type: 'function',
      detail: suggestion.detail,
    }));
}

function readableContext(
  state: EditorState,
  pos: number
): { doc: string; token: { from: number; text: string } } {
  const doc = state.doc.toString();
  return { doc, token: identifierAtCursor(doc, pos) };
}

function referencedColumnsSource(
  intelligence: SqlIntelligence,
  tables: TableInfo[]
): CompletionSource {
  const hashComments = intelligence.dialectKey === 'mysql';

  return ifNotIn(SQL_EXCLUDED_NODES, (context) => {
    const { doc, token } = readableContext(context.state, context.pos);
    if (isQualifiedIdentifierAt(doc, context.pos)) return null;
    if (!token.text && !context.explicit) return null;

    const options = referencedColumnCompletions(doc, context.pos, tables, {
      defaultSchema: intelligence.defaultSchema,
      hashComments,
    });

    if (options.length === 0) return null;

    return {
      from: token.from,
      options,
      validFor: /^[\p{L}\p{N}_$]*$/u,
    };
  });
}

function buildSqlLanguage(
  intelligence: SqlIntelligence,
  tables: TableInfo[]
): LanguageSupport {
  const dialect = sqlDialectFor(intelligence.dialectKey);
  const support: Extension[] = [];

  if (intelligence.schema) {
    support.push(
      dialect.language.data.of({
        autocomplete: schemaCompletionSource({
          dialect,
          schema: intelligence.schema,
          defaultSchema: intelligence.defaultSchema,
        }),
      })
    );
  }

  const keywordSource = keywordCompletionSource(
    dialect,
    true,
    (label, type) => ({
      label,
      type,
      boost: -1,
    })
  );

  support.push(
    dialect.language.data.of({
      autocomplete: (context: CompletionContext) => {
        if (
          isQualifiedIdentifierAt(
            context.state.doc.toString(),
            context.pos
          )
        ) {
          return null;
        }
        return keywordSource(context);
      },
    })
  );

  const functions = functionCompletions(dialect, intelligence.dialectKey);
  if (functions.length > 0) {
    const rawFunctionSource = completeFromList(functions);
    support.push(
      dialect.language.data.of({
        autocomplete: ifNotIn(SQL_EXCLUDED_NODES, (context) => {
          if (
            isQualifiedIdentifierAt(
              context.state.doc.toString(),
              context.pos
            )
          ) {
            return null;
          }
          return rawFunctionSource(context);
        }),
      })
    );
  }

  support.push(
    dialect.language.data.of({
      autocomplete: referencedColumnsSource(intelligence, tables),
    })
  );

  return new LanguageSupport(dialect.language, support);
}

function editableExtension(disabled: boolean): Extension {
  return [
    EditorView.editable.of(!disabled),
    EditorState.readOnly.of(disabled),
  ];
}

function placeholderExtension(text: string | undefined): Extension {
  return text ? cmPlaceholder(text) : [];
}

export function SqlEditor({
  value,
  onChange,
  onRun,
  adapter,
  tables,
  configuredSchema,
  disabled = false,
  placeholder = '',
  ariaLabel = 'Query editor',
}: SqlEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  const configCompartmentRef = useRef<Compartment | null>(null);
  if (!configCompartmentRef.current) {
    configCompartmentRef.current = new Compartment();
  }
  const editableCompartmentRef = useRef<Compartment | null>(null);
  if (!editableCompartmentRef.current) {
    editableCompartmentRef.current = new Compartment();
  }
  const placeholderCompartmentRef = useRef<Compartment | null>(null);
  if (!placeholderCompartmentRef.current) {
    placeholderCompartmentRef.current = new Compartment();
  }

  const configCompartment = configCompartmentRef.current;
  const editableCompartment = editableCompartmentRef.current;
  const placeholderCompartment = placeholderCompartmentRef.current;

  const intelligence = useMemo(
    () => buildSqlIntelligence(adapter, tables, configuredSchema),
    [adapter, tables, configuredSchema]
  );

  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRun);
  const disabledRef = useRef(disabled);
  const placeholderRef = useRef(placeholder);
  const ariaLabelRef = useRef(ariaLabel);
  const intelligenceRef = useRef(intelligence);
  const tablesRef = useRef(tables);

  valueRef.current = value;
  onChangeRef.current = onChange;
  onRunRef.current = onRun;
  disabledRef.current = disabled;
  placeholderRef.current = placeholder;
  ariaLabelRef.current = ariaLabel;
  intelligenceRef.current = intelligence;
  tablesRef.current = tables;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const state = EditorState.create({
      doc: valueRef.current,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        dropCursor(),
        bracketMatching(),
        indentOnInput(),
        indentUnit.of('  '),
        EditorState.tabSize.of(2),
        EditorView.lineWrapping,
        editorTheme,
        syntaxHighlighting(sqlHighlightStyle),
        configCompartment.of(
          buildSqlLanguage(intelligenceRef.current, tablesRef.current)
        ),
        editableCompartment.of(editableExtension(disabledRef.current)),
        placeholderCompartment.of(
          placeholderExtension(placeholderRef.current)
        ),
        EditorView.contentAttributes.of({
          'aria-label': ariaLabelRef.current,
          spellcheck: 'false',
          autocapitalize: 'off',
          autocorrect: 'off',
          autocomplete: 'off',
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
        autocompletion({
          activateOnTyping: true,
          activateOnTypingDelay: 80,
          icons: true,
          closeOnBlur: true,
        }),
        closeBrackets(),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        Prec.highest(
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                onRunRef.current();
                return true;
              },
            },
          ])
        ),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    return () => {
      viewRef.current = null;
      view.destroy();
    };
  }, [configCompartment, editableCompartment, placeholderCompartment]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({
      effects: configCompartment.reconfigure(
        buildSqlLanguage(intelligence, tables)
      ),
    });
  }, [configCompartment, intelligence, tables]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({
      effects: editableCompartment.reconfigure(
        editableExtension(disabled)
      ),
    });
  }, [disabled, editableCompartment]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({
      effects: placeholderCompartment.reconfigure(
        placeholderExtension(placeholder)
      ),
    });
  }, [placeholder, placeholderCompartment]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    const current = view.state.doc.toString();
    if (current === value) return;

    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      selection: { anchor: value.length },
      scrollIntoView: true,
    });
  }, [value]);

  return <div ref={hostRef} className="h-full" />;
}
