import sys

path = 'src/components/chat/ChatWindow.tsx'
with open(path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# Remove any trailing empty lines or lines with just whitespace/closing braces that might be extra
while lines and (lines[-1].strip() in ['', '}', ');', '</div>'] or not lines[-1].strip()):
    lines.pop()

# Now re-add exactly what's needed to close ChatWindow
lines.append('      </div>\n')
lines.append('    </div>\n')
lines.append('  );\n')
lines.append('}\n')

with open(path, 'w', encoding='utf-8') as f:
    f.writelines(lines)
