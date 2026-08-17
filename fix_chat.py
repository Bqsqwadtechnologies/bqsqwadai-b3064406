import sys

with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# Look for the last line of input
last_input_idx = -1
for i, line in enumerate(lines):
    if 'ref={fileInputRef}' in line:
        last_input_idx = i
        break

if last_input_idx != -1:
    # Find the closing tag for the input
    closing_idx = -1
    for i in range(last_input_idx, len(lines)):
        if '/>' in lines[i]:
            closing_idx = i
            break
    
    if closing_idx != -1:
        # Keep everything up to the closing tag of the input
        new_lines = lines[:closing_idx + 1]
        # Append the three closing divs and function end
        new_lines.append('      </div>\n')
        new_lines.append('    </div>\n')
        new_lines.append('  );\n')
        new_lines.append('}\n')
        
        with open('src/components/chat/ChatWindow.tsx', 'w') as f:
            f.writelines(new_lines)
        print("Fixed ChatWindow.tsx")
    else:
        print("Could not find input closing tag")
else:
    print("Could not find fileInputRef")
