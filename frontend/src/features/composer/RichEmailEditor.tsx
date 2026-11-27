import * as React from 'react'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Bold, Italic, Link2, List, ListOrdered, Redo, Undo } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { VariablePickerButton } from '@/features/composer/VariablePickerButton'
import { cn } from '@/lib/utils'

interface RichEmailEditorProps {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  extraVariables?: string[]
}

export function RichEmailEditor({
  value,
  onChange,
  placeholder = 'Write your email body here. Use {{name}} to personalize...',
  extraVariables = [],
}: RichEmailEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getHTML())
    },
    editorProps: {
      attributes: {
        class:
          'min-h-[170px] w-full px-3 py-2.5 text-sm leading-relaxed focus:outline-none [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-primary [&_a]:underline',
      },
    },
  })

  React.useEffect(() => {
    if (editor && editor.getHTML() !== value) {
      editor.commands.setContent(value, false)
    }
  }, [editor, value])

  const handleAddLink = () => {
    if (!editor) return
    const previousUrl = editor.getAttributes('link').href as string | undefined
    const url = window.prompt('Enter URL (https://...)', previousUrl ?? 'https://')
    if (url === null) return
    if (url.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run()
  }

  return (
    <div className="overflow-hidden rounded-lg border bg-background focus-within:ring-2 focus-within:ring-ring">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', editor?.isActive('bold') && 'bg-accent')}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            aria-label="Bold"
          >
            <Bold className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', editor?.isActive('italic') && 'bg-accent')}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            aria-label="Italic"
          >
            <Italic className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', editor?.isActive('bulletList') && 'bg-accent')}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            aria-label="Bullet list"
          >
            <List className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', editor?.isActive('orderedList') && 'bg-accent')}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            aria-label="Ordered list"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', editor?.isActive('link') && 'bg-accent')}
            onClick={handleAddLink}
            aria-label="Insert link"
          >
            <Link2 className="h-3.5 w-3.5" />
          </Button>
          <Separator orientation="vertical" className="mx-1 h-5" />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => editor?.chain().focus().undo().run()}
            aria-label="Undo"
          >
            <Undo className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => editor?.chain().focus().redo().run()}
            aria-label="Redo"
          >
            <Redo className="h-3.5 w-3.5" />
          </Button>
        </div>

        <VariablePickerButton
          extraVariables={extraVariables}
          onSelect={(token) => editor?.chain().focus().insertContent(token).run()}
        />
      </div>

      <EditorContent editor={editor} />
    </div>
  )
}
