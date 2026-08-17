with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# The parser is failing at 1247/1248.
# 1244: </div>
# 1245: </div>
# 1246: </div>
# 1247: );
# 1248: }

# If the error is still ')' expected at 1247, and 1247 is the closing paren,
# it means the JSX inside the parens isn't properly closed.

# Let's try 4 divs.
new_lines = lines[:1244]
new_lines.append('        </div>\n')
new_lines.append('      </div>\n')
new_lines.append('    </div>\n')
new_lines.append('  </div>\n')
new_lines.append('  );\n')
new_lines.append('}\n')

with open('src/components/chat/ChatWindow.tsx', 'w') as f:
    f.writelines(new_lines)
print("Updated to 4 total closing divs")
