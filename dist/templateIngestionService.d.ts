import { ConfluenceClient } from './confluenceClient';
export interface TemplateSection {
    id: string;
    heading: string;
    contentXhtml: string;
}
export declare class TemplateIngestionService {
    private readonly client;
    constructor(client: Pick<ConfluenceClient, 'getPage'>);
    ingestTemplate(pageId: string): Promise<TemplateSection[]>;
}
