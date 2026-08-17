import sys

path = 'src/components/chat/ChatWindow.tsx'
with open(path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

def count_tags(lines, tag_name):
    opening = 0
    closing = 0
    for line in lines:
        opening += line.count(f'<{tag_name}')
        closing += line.count(f'</{tag_name}>')
    return opening, closing

tags = ['div', 'header', 'footer', 'ol', 'li', 'figure', 'figcaption', 'ul', 'button', 'span', 'p']
for t in tags:
    op, cl = count_tags(lines, t)
    print(f"{t}: {op} vs {cl}")

# The build error points to line 1245:1. 
# "Unexpected token. Did you mean {'}'} or &rbrace;?"
# This usually happens when a JSX expression is incomplete or a bracket is in a place where it is interpreted as text.

# Let's check the very end of the file.
print("--- LAST 20 LINES ---")
for i, line in enumerate(lines[-20:]):
    print(f"{len(lines)-20+i+1}: {line}", end='')
