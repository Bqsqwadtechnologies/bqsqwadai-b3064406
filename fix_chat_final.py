with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# Let's try 3 divs one more time, but using '    ' indentation to match 1246.
new_lines = lines[:1244]
new_lines.append('      </div>\n')
new_lines.append('    </div>\n')
new_lines.append('  </div>\n')
new_lines.append('  );\n')
new_lines.append('}\n')

with open('src/components/chat/ChatWindow.tsx', 'w') as f:
    f.writelines(new_lines)
print("Restored to 3 closing divs with proper indentation")
