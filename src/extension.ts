import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export function activate(context: vscode.ExtensionContext) {
    let disposable = vscode.commands.registerCommand('efficient-log-viewer.open', async (uri: vscode.Uri) => {
        if (!uri) {
            const uris = await vscode.window.showOpenDialog({
                canSelectFolders: false,
                canSelectMany: false,
                filters: { 'Logs': ['log', 'txt', '*'] }
            });
            if (uris && uris[0]) {
                uri = uris[0];
            } else {
                return;
            }
        }

        const panel = vscode.window.createWebviewPanel(
            'logViewer',
            `Log Viewer: ${path.basename(uri.fsPath)}`,
            vscode.ViewColumn.One,
            {
                enableScripts: true,
                retainContextWhenHidden: true
            }
        );

        const htmlPath = path.join(context.extensionPath, 'log-viewer-efficient-search.html');
        let htmlContent = fs.readFileSync(htmlPath, 'utf8');

        // Inject the initial file info
        const stats = fs.statSync(uri.fsPath);
        const fileInfo = {
            name: path.basename(uri.fsPath),
            size: stats.size,
            path: uri.fsPath
        };

        panel.webview.html = getHtmlContent(htmlContent, fileInfo);

        panel.webview.onDidReceiveMessage(
            async message => {
                switch (message.command) {
                    case 'read':
                        const { offset, length } = message;
                        try {
                            const buffer = Buffer.alloc(length);
                            const fd = fs.openSync(uri.fsPath, 'r');
                            const bytesRead = fs.readSync(fd, buffer, 0, length, offset);
                            fs.closeSync(fd);
                            
                            const text = buffer.toString('utf8', 0, bytesRead);
                            panel.webview.postMessage({
                                command: 'chunk',
                                text,
                                offset,
                                bytesRead,
                                total: stats.size,
                                requestId: message.requestId
                            });
                        } catch (err: any) {
                            panel.webview.postMessage({
                                command: 'error',
                                message: err.message
                            });
                        }
                        return;
                }
            },
            undefined,
            context.subscriptions
        );
    });

    context.subscriptions.push(disposable);
}

function getHtmlContent(template: string, fileInfo: any): string {
    // We'll inject the file info into a global variable so the Webview knows what to load
    const scriptInjection = `
        <script>
            window.initialFileInfo = ${JSON.stringify(fileInfo)};
        </script>
    `;
    // Insert before </head>
    return template.replace('</head>', `${scriptInjection}</head>`);
}

export function deactivate() {}
